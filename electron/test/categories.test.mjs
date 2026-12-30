import test from "node:test"; import assert from "node:assert";
import { readFileSync } from "node:fs";
import { CATEGORIES, rankByCategory, locationCategories, sanitizeSmartRules,
  evaluateSmartRules, DEFAULT_SMART_RULES, validateException, matchesException,
  privacyGuardScore, validDedicatedToken } from "../../src/lib/categories.ts";
import { createStore, createAccount, adminAction, adminServerAction, pickServer,
  adminCreateDedicatedToken, redeemDedicatedToken, adminDedicated,
  serializeStore, deserializeStore } from "../../server/backend/core.mjs";

test("categories: task ranking, sample never real, p2p/owner flags", () => {
  assert.equal(CATEGORIES.length, 5);
  const locs = [
    { id: "a", city: "Miami", country: "US", sample: true, latency: 10, load: 10, categories: ["gaming"] },
    { id: "b", city: "NYC", country: "US", latencyMs: 80, loadPct: 20, categories: ["gaming"] },
    { id: "c", city: "Dallas", country: "US", latencyMs: 30, loadPct: 90, categories: ["gaming"] },
    { id: "d", city: "Home", country: "US", kind: "own", p2pAllowed: true },
  ];
  const g = rankByCategory(locs, "gaming");
  assert.equal(g.real[0].id, "c"); // latency wins for gaming despite load
  assert.equal(g.sample[0].id, "a");
  assert.match(rankByCategory(locs, "streaming").note, /No real streaming/);
  assert.ok(locationCategories(locs[3]).includes("owner-operated"));
  assert.ok(locationCategories(locs[3]).includes("torrenting"));
});
test("smart rules OFF by default; wifi/app/startup evaluation", () => {
  assert.equal(DEFAULT_SMART_RULES.enabled, false);
  assert.equal(evaluateSmartRules(DEFAULT_SMART_RULES, { kind: "wifi", ssid: "x", secured: false }).action, "none");
  const r = sanitizeSmartRules({ enabled: true, savedSsids: ["Home"], appRules: [{ app: "Steam", action: "connect" }, { app: "C:\\evil.exe" }] });
  assert.equal(r.appRules.length, 1); // paths refused
  assert.equal(evaluateSmartRules(r, { kind: "wifi", ssid: "Cafe", secured: false }).action, "connect");
  assert.equal(evaluateSmartRules(r, { kind: "wifi", ssid: "home", secured: false }).action, "none"); // saved wins
  assert.equal(evaluateSmartRules(r, { kind: "app-launch", app: "steam" }).action, "connect");
  assert.equal(sanitizeSmartRules({ enabled: "yes" }).enabled, false);
});
test("exceptions validated, subdomain match, warning present", () => {
  assert.equal(validateException({ type: "domain", value: "https://bank.com/x" }).ok, false);
  const v = validateException({ type: "domain", value: "Bank.Example.com" });
  assert.equal(v.ok, true); assert.match(v.warning, /real IP/);
  assert.equal(matchesException([v.rule], "login.bank.example.com"), true);
  assert.equal(matchesException([v.rule], "evilbank.example.com"), false);
  assert.equal(validateException({ type: "app", value: "/usr/bin/x" }).ok, false);
});
test("privacy guard score + token format", () => {
  assert.equal(privacyGuardScore([]).score, 0);
  assert.equal(privacyGuardScore(["win-ad-id", "bogus"]).done, 1);
  assert.equal(validDedicatedToken("WKD-ABCD-2345-EFGH"), true);
  assert.equal(validDedicatedToken("WKD-ABCI-2345-EFGH"), false); // I excluded
  assert.equal(validDedicatedToken("hello"), false);
});
test("backend: category pick + token dedicated IP lifecycle", () => {
  const store = createStore();
  adminServerAction(store, "add", { id: "mia-game", city: "Miami", country: "US", categories: ["gaming"], host: "203.0.113.5" });
  adminServerAction(store, "add", { id: "nyc-gen", city: "NYC", country: "US", host: "203.0.113.6" });
  assert.equal(pickServer(store, { category: "gaming" }).server.id, "mia-game");
  assert.equal(pickServer(store, { category: "streaming" }).ok, false);
  assert.equal(pickServer(store, { category: "bogus" }).ok, false);
  const acct = createAccount(store);
  const t = adminCreateDedicatedToken(store, { serverId: "mia-game", dedicatedIp: "203.0.113.9", days: 30 });
  assert.equal(t.ok, true); assert.match(t.token, /^WKD-/);
  assert.ok(!serializeStore(store).includes(t.token)); // hash only
  assert.equal(redeemDedicatedToken(store, acct.accountNumber, t.token).ok, false); // pending
  adminAction(store, acct.accountNumber, "grant-free", { days: 30 });
  const r = redeemDedicatedToken(store, acct.accountNumber, t.token);
  assert.equal(r.ok, true); assert.equal(r.dedicated.serverId, "mia-game");
  assert.equal(redeemDedicatedToken(store, acct.accountNumber, t.token).ok, false); // deleted
  assert.equal(adminDedicated(store).unredeemedTokens, 0);
  const restored = deserializeStore(serializeStore(store));
  assert.equal(adminDedicated(restored).assigned.length, 1); // survives restart
  const app = readFileSync(new URL("../../src/app/App.tsx", import.meta.url), "utf8");
  assert.ok(app.includes("<CategoriesPanel") && app.includes("0.8.10"));
});
