import test from "node:test"; import assert from "node:assert";
import { createStore, createAccount, adminAction, registerDevice, issueAccessToken,
  verifyAccessToken, registerServerPeer, peerSyncPlan, accessPublicKey,
  serializeStore, deserializeStore } from "../../server/backend/core.mjs";
import { CONNECTION_METHODS, parseOpenVpnConfig, parseShadowsocksUri,
  accessGate, parseAccessToken, verifyAccessSignature, STRINGS6 } from "../../src/lib/methods.ts";

const KEY = "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA="; // valid-format WG pubkey
function granted(plan = "free", days = 30) {
  const s = createStore(); const a = createAccount(s).accountNumber;
  adminAction(s, a, plan === "free" ? "grant-free" : "set-plan", { plan, days });
  return { s, a };
}
test("pending/denied/expired get no token, no device, no peer", () => {
  const s = createStore(); const a = createAccount(s).accountNumber;
  assert.equal(issueAccessToken(s, a, "device-aaa1").ok, false); // pending
  assert.equal(registerDevice(s, a, "device-aaa1").ok, false);
  assert.equal(registerServerPeer(s, a, "default", KEY).ok, false);
  adminAction(s, a, "deny");
  assert.equal(issueAccessToken(s, a, "device-aaa1").ok, false);
  const { s: s2, a: a2 } = granted("pro", 1);
  const later = Date.now() + 2 * 864e5;
  assert.equal(issueAccessToken(s2, a2, "device-aaa1", { now: later }).ok, false); // expired plan
});
test("signed token verifies; tamper/expiry/skew/device-swap all fail", async () => {
  const { s, a } = granted("pro");
  const t = issueAccessToken(s, a, "device-aaa1"); assert.ok(t.ok);
  assert.ok(verifyAccessToken(s, t.token, { deviceId: "device-aaa1" }).ok);
  assert.equal(verifyAccessToken(s, t.token, { deviceId: "device-bbb2" }).ok, false);
  const [v, body, sig] = t.token.split(".");
  const payload = JSON.parse(Buffer.from(body, "base64url").toString());
  payload.plan = "pro"; payload.exp += 99999999; // tamper: extend life
  const forged = `${v}.${Buffer.from(JSON.stringify(payload)).toString("base64url")}.${sig}`;
  assert.equal(verifyAccessToken(s, forged).ok, false);
  assert.equal(verifyAccessToken(s, t.token, { now: Date.now() + 16 * 60e3 }).ok, false); // expired
  assert.ok(verifyAccessToken(s, t.token, { now: Date.now() + 15 * 60e3 + 30e3 }).ok); // within skew
  assert.equal(verifyAccessToken(s, t.token, { now: Date.now() - 5 * 60e3 }).ok, false); // future iat
  assert.equal(verifyAccessToken(s, "garbage").ok, false);
  assert.equal(verifyAccessToken(s, "").ok, false);
  // client-side gate + real Ed25519 signature check
  assert.ok(accessGate(t.token, "device-aaa1").ok);
  assert.equal(accessGate(t.token, "device-bbb2").ok, false);
  assert.equal(accessGate(forged, "device-aaa1").ok, true); // client alone can't tell — backend/peer does
  assert.ok(await verifyAccessSignature(t.token, t.publicKeyB64));
  assert.equal(await verifyAccessSignature(forged, t.publicKeyB64), false);
  assert.equal(parseAccessToken(t.token).plan, "pro");
});
test("deny/revoke instantly kills token + peer; peer-sync emits remove command", () => {
  const { s, a } = granted("basic");
  const t = issueAccessToken(s, a, "device-aaa1"); assert.ok(t.ok);
  assert.ok(registerServerPeer(s, a, "us-1", KEY).ok);
  assert.deepEqual(peerSyncPlan(s, "us-1").keep, [KEY]);
  adminAction(s, a, "deny");
  assert.equal(verifyAccessToken(s, t.token).ok, false); // epoch bumped
  const plan = peerSyncPlan(s, "us-1");
  assert.deepEqual(plan.keep, []);
  assert.equal(plan.remove.length, 1);
  assert.match(plan.remove[0].command, /wg set wg0 peer .* remove/);
  assert.equal(registerDevice(s, a, "device-ccc3").ok, false);
  // re-approve does not resurrect old token; fresh sign-in works
  adminAction(s, a, "grant-free", { days: 30 });
  assert.equal(verifyAccessToken(s, t.token).ok, false);
  assert.ok(issueAccessToken(s, a, "device-aaa1").ok);
});
test("device limit + trial plan enforced at token issue; removed device token dies", () => {
  const { s, a } = granted("free"); // 1 device
  assert.ok(issueAccessToken(s, a, "device-aaa1").ok);
  assert.equal(issueAccessToken(s, a, "device-bbb2").ok, false); // limit
  adminAction(s, a, "start-trial", { plan: "pro", days: 7 }); // trial = 10 devices
  const t = issueAccessToken(s, a, "device-bbb2"); assert.ok(t.ok); assert.equal(t.plan, "pro");
  adminAction(s, a, "remove-devices");
  assert.equal(verifyAccessToken(s, t.token).ok, false);
});
test("peers + epoch survive persistence; ephemeral key is labeled", () => {
  const { s, a } = granted("pro");
  registerServerPeer(s, a, "us-1", KEY);
  const s2 = deserializeStore(serializeStore(s));
  assert.deepEqual(peerSyncPlan(s2, "us-1").keep, [KEY]);
  assert.match(accessPublicKey(createStore(), {}).note, /Ephemeral/);
});
test("connection methods: catalog honest, ovpn/ss parsers refuse bad configs", () => {
  assert.equal(CONNECTION_METHODS.length, 6);
  assert.ok(CONNECTION_METHODS.every(m => m.note.length > 20));
  assert.equal(CONNECTION_METHODS.filter(m => m.status === "ready-own-server").length, 1);
  const ovpn = "client\nremote vpn.example.com 1194 udp\n<ca>\nMIIB\n</ca>\nauth-user-pass\n";
  const r = parseOpenVpnConfig(ovpn); assert.ok(r.ok); assert.equal(r.remote, "vpn.example.com");
  assert.equal(parseOpenVpnConfig(ovpn + "up /tmp/evil.sh\n").ok, false); // script hook refused
  assert.equal(parseOpenVpnConfig("client\nremote x 443 tcp\n").ok, false); // no CA
  const ss = "ss://" + Buffer.from("aes-256-gcm:secretpw").toString("base64url") + "@proxy.example.com:8388#Home";
  const sr = parseShadowsocksUri(ss); assert.ok(sr.ok); assert.equal(sr.method, "aes-256-gcm");
  assert.ok(!JSON.stringify(sr).includes("secretpw"));
  const weak = "ss://" + Buffer.from("rc4-md5:pw").toString("base64url") + "@h.example.com:8388";
  assert.equal(parseShadowsocksUri(weak).ok, false);
  assert.deepEqual(Object.keys(STRINGS6.en), Object.keys(STRINGS6.es));
});
