import test from "node:test"; import assert from "node:assert";
import { generateKeyPairSync, sign } from "node:crypto";
import { createStore, createAccount, adminAction, setAdminSettings, queueNotification,
  deliverOutbox, deliveryStatus, testAlert, prometheusMetrics, adminGroupAction,
  adminGroups, adminCreateInvite, redeemInvite, adminInvites, recordUsage,
  issueAccessToken, registerServerPeer, verifyOidcJwt, exportBackup, restoreBackup,
  serializeStore, deserializeStore, securityFeed } from "../../server/backend/core.mjs";
import { buildSmtpMessage } from "../../server/backend/smtp.mjs";

const granted = () => { const s = createStore(); const a = createAccount(s);
  adminAction(s, a.accountNumber, "grant-free", { days: 30 }); return [s, a]; };

test("webhook/discord OFF by default; delivery only when toggled + env set", async () => {
  const s = createStore();
  assert.equal(testAlert(s).queued, false);
  setAdminSettings(s, { webhookNotifications: true, discordNotifications: true });
  assert.equal(testAlert(s).queued, true);
  const calls = [];
  const fetchFn = async (url, opts) => { calls.push([url, JSON.parse(opts.body)]); return { ok: true }; };
  // no env destinations -> stays pending, never fake-sent
  let r = await deliverOutbox(s, {}, { fetchFn });
  assert.equal(r.sent, 0); assert.equal(r.pending, 1); assert.equal(calls.length, 0);
  r = await deliverOutbox(s, { ALERT_WEBHOOK_URL: "https://hooks.example.com/x",
    DISCORD_WEBHOOK_URL: "https://discord.com/api/webhooks/1/abc" }, { fetchFn });
  assert.equal(r.sent, 1); assert.equal(calls.length, 2);
  assert.ok(calls[1][1].content.includes("test alert"));
  const st = deliveryStatus(s, { ALERT_WEBHOOK_URL: "https://hooks.example.com/secret" });
  assert.equal(st.configured.webhook, true);
  assert.ok(!JSON.stringify(st).includes("secret"), "webhook URL must never be returned");
});

test("SMTP: message built safely, delivery via injected sender", async () => {
  const msg = buildSmtpMessage({ from: "a@b.c", to: "d@e.f", subject: "hi\r\nBcc: x", text: ".dot line" });
  assert.ok(msg.includes("Subject: hi Bcc: x\r\n")); assert.ok(!/^Bcc:/m.test(msg));
  assert.ok(msg.includes("\r\n..dot line"));
  const s = createStore(); setAdminSettings(s, { securityNotifications: true });
  queueNotification(s, "security-alert", "boom");
  let sent = null;
  const r = await deliverOutbox(s, { SMTP_HOST: "smtp.example.com", SMTP_FROM: "a@b.c", SMTP_TO: "d@e.f" },
    { smtpFn: async (cfg, m) => { sent = [cfg.host, m.subject]; } });
  assert.equal(r.sent, 1); assert.deepEqual(sent, ["smtp.example.com", "Wicked VPN alert: security-alert"]);
});

test("prometheus metrics expose accounts/security/usage", () => {
  const [s, a] = granted(); recordUsage(s, a.accountNumber, 1000, 2000, "srv1");
  const m = prometheusMetrics(s);
  assert.ok(m.includes('wicked_accounts_total{plan="free"} 1'));
  assert.ok(m.includes("wicked_usage_bytes_total 3000"));
  assert.ok(m.includes("wicked_security_alerts_unacknowledged"));
});

test("groups grant plan; invites redeem once, hashed at rest", () => {
  const s = createStore(); const a = createAccount(s);
  assert.equal(adminGroupAction(s, "create", { name: "Family", plan: "basic" }).ok, true);
  adminAction(s, a.accountNumber, "set-group", { groupId: "family" });
  assert.equal(adminGroups(s).groups[0].members, 1);
  const t = issueAccessToken(s, a.accountNumber, "device-1234");
  assert.equal(t.ok, true); assert.equal(t.plan, "basic"); // group plan wins over none
  const inv = adminCreateInvite(s, { plan: "pro", days: 30, maxUses: 1 });
  assert.ok(inv.code.startsWith("WICKED-"));
  assert.ok(!JSON.stringify(adminInvites(s)).includes(inv.code));
  assert.ok(!serializeStore(s).includes(inv.code), "raw invite code must not persist");
  const b = createAccount(s);
  assert.equal(redeemInvite(s, b.accountNumber, inv.code).plan, "pro");
  const c = createAccount(s);
  assert.equal(redeemInvite(s, c.accountNumber, inv.code).ok, false); // used up
});

test("data limit enforcement: over limit kills token + peers, reset restores", () => {
  const [s, a] = granted();
  adminAction(s, a.accountNumber, "set-data-limit", { dataLimitGb: 0.001 }); // 1MB
  const peer = Buffer.alloc(32, 7).toString("base64");
  assert.equal(registerServerPeer(s, a.accountNumber, "default", peer).ok, true);
  const u = recordUsage(s, a.accountNumber, 2_000_000, 0, "default");
  assert.equal(u.overDataLimit, true); assert.equal(u.peersRemoved, 1);
  assert.equal(issueAccessToken(s, a.accountNumber, "device-1234").ok, false);
  assert.ok(securityFeed(s).alerts.some(x => x.kind === "data-limit"));
  adminAction(s, a.accountNumber, "reset-usage");
  assert.equal(issueAccessToken(s, a.accountNumber, "device-1234").ok, true);
});

test("OIDC admin: RS256 + allowlist roles, rejects bad aud/email/alg", () => {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const jwk = { ...publicKey.export({ format: "jwk" }), kid: "k1" };
  const b64u = o => Buffer.from(JSON.stringify(o)).toString("base64url");
  const mk = (payload, alg = "RS256") => {
    const body = b64u({ alg, kid: "k1" }) + "." + b64u(payload);
    return body + "." + sign("sha256", Buffer.from(body), privateKey).toString("base64url");
  };
  const base = { iss: "https://id.example.com", aud: "wicked-admin", exp: Math.floor(Date.now()/1000) + 600,
    email: "john@example.com", email_verified: true };
  const opts = { jwks: { keys: [jwk] }, issuer: base.iss, audience: "wicked-admin",
    emails: ["op@example.com"], superEmails: ["john@example.com"] };
  assert.equal(verifyOidcJwt(mk(base), opts).role, "super");
  assert.equal(verifyOidcJwt(mk({ ...base, email: "op@example.com" }), opts).role, "operator");
  assert.equal(verifyOidcJwt(mk({ ...base, email: "eve@example.com" }), opts).ok, false);
  assert.equal(verifyOidcJwt(mk({ ...base, aud: "other" }), opts).ok, false);
  assert.equal(verifyOidcJwt(mk(base, "none"), opts).ok, false);
  assert.equal(verifyOidcJwt(mk({ ...base, exp: 1 }), opts).ok, false);
});

test("backup/restore round-trip + tamper rejection, groups/invites persist", () => {
  const [s, a] = granted();
  adminGroupAction(s, "create", { name: "Crew", plan: "pro" });
  adminCreateInvite(s, { plan: "basic" });
  const backup = exportBackup(s);
  assert.ok(!JSON.stringify(backup).includes(a.accountNumber.replace(/\s/g, "")));
  const s2 = createStore();
  assert.equal(restoreBackup(s2, backup).ok, true);
  assert.equal(s2.accounts.size, 1); assert.equal(adminGroups(s2).groups.length, 1);
  assert.equal(adminInvites(s2).invites.length, 1);
  const tampered = JSON.parse(JSON.stringify(backup)); tampered.data.created = 999;
  assert.equal(restoreBackup(createStore(), tampered).ok, false);
  const s3 = deserializeStore(serializeStore(s));
  assert.equal(adminGroups(s3).groups.length, 1);
});
