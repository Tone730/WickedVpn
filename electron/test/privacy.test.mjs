import test from "node:test"; import assert from "node:assert/strict";
import { createStore, createAccount, verifyAccount, adminAction, adminListUsers, registerDevice, serializeStore, deserializeStore, recordUsage, usageStats, createTicket, rejectPersonalFields, scrubPersonalText, pruneStore, transparencyReport, warrantCanary, recordLegalRequest, DATA_INVENTORY } from "../../server/backend/core.mjs";

test("account creation rejects personal fields, stores none", () => {
  const s = createStore();
  assert.equal(createAccount(s, undefined, { email: "a@b.com" }).ok, false);
  assert.equal(rejectPersonalFields({ name: "John" }).ok, false);
  const a = createAccount(s); assert.ok(a.accountNumber);
  const stored = [...s.accounts.values()][0];
  for (const f of ["name","email","phone","address","lastSeenAt"]) assert.equal(f in stored, false, f);
  assert.equal(stored.createdAt % 864e5, 0); // day granularity
});
test("verify does not record last-seen/connection time", () => {
  const s = createStore(); const a = createAccount(s);
  assert.ok(verifyAccount(s, a.accountNumber).ok);
  assert.equal([...s.accounts.values()][0].lastSeenAt, undefined);
  assert.equal(adminListUsers(s).users[0].lastSeenAt, null);
});
test("device ids stored hashed only", () => {
  const s = createStore(); const a = createAccount(s);
  adminAction(s, a.accountNumber, "grant-free", { days: 30 });
  assert.ok(registerDevice(s, a.accountNumber, "device-secret-1").ok);
  const json = serializeStore(s);
  assert.equal(json.includes("device-secret-1"), false);
  assert.ok(json.includes("h:"));
});
test("usage is aggregate only, no timeline; old history migrates+drops", () => {
  const s = createStore(); const a = createAccount(s);
  recordUsage(s, a.accountNumber, 100, 50, "us-1"); recordUsage(s, a.accountNumber, 10, 5, "us-1");
  assert.equal(s.usage, undefined); assert.equal(usageStats(s).totalBytes, 165);
  const old = deserializeStore(JSON.stringify({ accounts: [], usage: [{ at: 1, userId: "x", serverId: "us-1", bytesIn: 7, bytesOut: 3 }] }));
  assert.equal(old.usage, undefined); assert.equal(usageStats(old).totalBytes, 10);
});
test("tickets and admin notes scrub emails/numbers", () => {
  const s = createStore(); const a = createAccount(s);
  const t = createTicket(s, a.accountNumber, "help a@b.com", "call 555-123-4567 acct 1234 5678 9012 3456");
  assert.equal(JSON.stringify(t).includes("a@b.com"), false);
  assert.match(scrubPersonalText("x@y.com"), /redacted/);
  adminAction(s, a.accountNumber, "set-note", { note: "email a@b.com" });
  assert.equal(adminListUsers(s).users[0].note.includes("a@b.com"), false);
});
test("retention prune drops old logs/tickets, keeps fresh", () => {
  const s = createStore(); const now = Date.now();
  s.securityEvents = [{ at: now - 40*864e5, kind: "x" }, { at: now, kind: "y" }];
  s.tickets = [{ status: "closed", updatedAt: now - 40*864e5 }, { status: "open", updatedAt: now - 40*864e5 }];
  s.adminLog = [{ at: now - 100*864e5 }, { at: now }];
  pruneStore(s, now);
  assert.equal(s.securityEvents.length, 1); assert.equal(s.tickets.length, 1); assert.equal(s.adminLog.length, 1);
});
test("transparency + canary honest states", () => {
  const s = createStore(); createAccount(s);
  const r = transparencyReport(s);
  assert.equal(r.audited, false); assert.ok(DATA_INVENTORY.some(d => d.stored === "never"));
  assert.equal(warrantCanary({}).published, false);
  assert.match(warrantCanary({}).statement, /NOT PUBLISHED/);
  const fresh = warrantCanary({ CANARY_STATEMENT: "ok", CANARY_UPDATED: new Date().toISOString() });
  assert.equal(fresh.fresh, true);
  assert.equal(warrantCanary({ CANARY_STATEMENT: "ok", CANARY_UPDATED: "2020-01-01" }).fresh, false);
  recordLegalRequest(s, { kind: "subpoena", outcome: "no-data" });
  assert.equal(transparencyReport(s).legalRequestsReceived, 1);
  assert.equal(JSON.stringify(s.legalRequests).includes("account"), false);
});
