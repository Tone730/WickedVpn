import test from "node:test"; import assert from "node:assert";
import { createStore, createAccount, verifyAccount, registerDevice, adminListUsers, adminAction, adminBulk, adminLog, accessState, effectivePlan } from "../../server/backend/core.mjs";
test("admin sees all users, no account numbers leaked", () => {
  const s = createStore(); const a = createAccount(s).accountNumber; createAccount(s);
  const list = adminListUsers(s); assert.equal(list.count, 2);
  assert.ok(!JSON.stringify(list).includes(a.replace(/\s/g, "")));
  assert.equal(list.users[0].access, "pending");
});
test("approve/deny/grant-free/plan/trial/revoke", () => {
  const s = createStore(); const a = createAccount(s).accountNumber;
  const id = adminListUsers(s).users[0].id;
  assert.equal(adminAction(s, id, "approve").user.access, "active");
  assert.equal(adminAction(s, id, "grant-free", { days: 30 }).user.plan, "free");
  assert.equal(adminAction(s, id, "set-plan", { plan: "pro", days: 30 }).user.plan, "pro");
  assert.equal(adminAction(s, id, "start-trial", { plan: "basic", days: 7 }).user.plan, "basic");
  assert.equal(verifyAccount(s, a).plan, "basic");
  adminAction(s, id, "end-trial"); assert.equal(verifyAccount(s, a).plan, "pro");
  adminAction(s, id, "deny"); assert.equal(registerDevice(s, a, "device-aaa1").ok, false);
  adminAction(s, id, "approve"); assert.ok(registerDevice(s, a, "device-aaa1").ok);
  assert.equal(adminAction(s, id, "revoke").user.access, "denied");
  assert.ok(adminLog(s).log.length >= 8);
});
test("expiry + bulk + delete", () => {
  const s = createStore(); createAccount(s); createAccount(s);
  assert.equal(adminBulk(s, "approve", { status: "pending" }).affected, 2);
  const id = adminListUsers(s).users[0].id;
  adminAction(s, id, "set-plan", { plan: "basic", days: 1 }, Date.now() - 2 * 864e5);
  assert.equal(adminListUsers(s).users.find(u => u.id === id).access, "expired");
  assert.equal(adminAction(s, id, "delete").deleted, true);
  assert.equal(adminListUsers(s).count, 1);
  assert.equal(adminAction(s, "nope", "approve").ok, false);
});
