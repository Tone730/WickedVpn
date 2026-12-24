import test from "node:test"; import assert from "node:assert";
import { createStore, recordSecurityEvent, securityFeed, acknowledgeAlert, acknowledgeAllAlerts,
  isLockedOut, clearLockout, checkDeviceChurn, hashIp, setAdminSettings, SECURITY } from "../../server/backend/core.mjs";

test("multiple failed attempts fire alert + lockout", () => {
  const s = createStore(); let r;
  for (let i = 0; i < SECURITY.threshold; i++)
    r = recordSecurityEvent(s, { kind:"token-invalid", ip:"1.2.3.4", detail:"/account/verify" });
  assert.ok(r.alert && r.alert.kind === "multiple-attempts");
  assert.equal(r.lockedOut, true);
  assert.equal(isLockedOut(s, "1.2.3.4").locked, true);
  assert.equal(isLockedOut(s, "9.9.9.9").locked, false);
  clearLockout(s, hashIp(s, "1.2.3.4"));
  assert.equal(isLockedOut(s, "1.2.3.4").locked, false);
});
test("honeypot + token tamper alert immediately, IPs hashed", () => {
  const s = createStore();
  recordSecurityEvent(s, { kind:"honeypot", ip:"5.5.5.5", detail:"/.env" });
  recordSecurityEvent(s, { kind:"token-tamper", ip:"5.5.5.5", userId:"abc123" });
  const feed = securityFeed(s);
  assert.equal(feed.unacknowledged, 2);
  assert.ok(!JSON.stringify(feed).includes("5.5.5.5"), "raw IP must never appear");
  assert.equal(feed.eventsByKind.honeypot, 1);
});
test("acknowledge one + all", () => {
  const s = createStore();
  recordSecurityEvent(s, { kind:"honeypot", ip:"1.1.1.1", detail:"/debug" });
  recordSecurityEvent(s, { kind:"honeypot", ip:"2.2.2.2", detail:"/debug" });
  const [a] = securityFeed(s).alerts;
  assert.equal(acknowledgeAlert(s, a.id).ok, true);
  assert.equal(securityFeed(s).unacknowledged, 1);
  assert.equal(acknowledgeAllAlerts(s).acknowledged, 1);
  assert.equal(securityFeed(s).unacknowledged, 0);
  assert.equal(acknowledgeAlert(s, "nope").ok, false);
});
test("device churn + ip velocity detected", () => {
  const s = createStore(); let alert = null;
  for (let i = 0; i < SECURITY.deviceChurn; i++) alert = checkDeviceChurn(s, "user12345678", "device-" + i, "3.3.3.3") ?? alert;
  assert.ok(alert && alert.kind === "device-churn");
  for (const ip of ["10.0.0.1","10.0.0.2","10.0.0.3"])
    recordSecurityEvent(s, { kind:"token-invalid", ip, userId:"user12345678" });
  assert.ok(securityFeed(s).alerts.some(a => a.kind === "ip-velocity"));
});
test("notifications OFF by default, queue only when toggled on", () => {
  const s = createStore();
  recordSecurityEvent(s, { kind:"honeypot", ip:"4.4.4.4", detail:"/.env" });
  assert.equal((s.outbox ?? []).length, 0);
  setAdminSettings(s, { securityNotifications:true });
  recordSecurityEvent(s, { kind:"honeypot", ip:"4.4.4.5", detail:"/.env" });
  assert.equal(s.outbox.length, 1);
  assert.equal(s.outbox[0].kind, "security-alert");
});
test("alert dedupe bumps count instead of spamming", () => {
  const s = createStore();
  for (let i = 0; i < 3; i++) recordSecurityEvent(s, { kind:"honeypot", ip:"6.6.6.6", detail:"/.env" });
  const feed = securityFeed(s);
  assert.equal(feed.alerts.length, 1); assert.equal(feed.alerts[0].count, 3);
});

test("v0.8.3 legit CONNECT retries never lock the owner out", () => {
  const s = createStore(); let r;
  for (let i = 0; i < SECURITY.threshold + 3; i++)
    r = recordSecurityEvent(s, { kind:"access-denied", ip:"5.6.7.8", detail:"no plan" });
  assert.equal(r.lockedOut, false);
  assert.equal(isLockedOut(s, "5.6.7.8").locked, false);
});
