import test from "node:test"; import assert from "node:assert";
import { estimateEarnings, EARNINGS_NOTE, validateChain, chainStats, CHAIN_NOTE,
  validatePortForward, sanitizePortForwards, KILL_SWITCH_STEPS, killSwitchVerdict,
  speedRecommendations, parseWireGuardImport, BENCHMARK, benchmarkVerdict, STRINGS4, t4 }
  from "../../src/lib/enhance4.ts";
import { createStore, createAccount, verifyAccount, validAccountNumber, health,
  SAMPLE_DIRECTORY, makeRateLimiter } from "../../server/backend/core.mjs";

test("earnings honest estimate", () => {
  assert.equal(estimateEarnings({ gbPerDay: 10, ratePerGb: 0, uptimePct: 100 }).monthly, 0);
  assert.equal(estimateEarnings({ gbPerDay: 10, ratePerGb: 0.1, uptimePct: 50 }).daily, 0.5);
  assert.equal(estimateEarnings({ gbPerDay: -1, ratePerGb: 1, uptimePct: 50 }), null);
  assert.ok(EARNINGS_NOTE.includes("$0"));
});
test("chain builder", () => {
  const h = id => ({ id, city: id, latencyMs: 20, sample: true });
  assert.ok(validateChain([h("a")]));
  assert.ok(validateChain([h("a"), h("a")]));
  assert.equal(validateChain([h("a"), h("b")]), null);
  assert.equal(chainStats([h("a"), h("b")]).totalLatencyMs, 40);
  assert.ok(CHAIN_NOTE.includes("plan only"));
});
test("port forwarding validation + sanitize", () => {
  const base = { id: "1", label: "game", protocol: "udp", externalPort: 51820, internalPort: 51820, enabled: true };
  assert.equal(validatePortForward(base, []), null);
  assert.ok(validatePortForward({ ...base, externalPort: 80 }, []));
  assert.ok(validatePortForward({ ...base, id: "2" }, [base]));
  assert.equal(validatePortForward({ ...base, id: "2", protocol: "tcp" }, [base]), null);
  assert.equal(sanitizePortForwards([base, { junk: 1 }, null]).length, 1);
  assert.deepEqual(sanitizePortForwards("nope"), []);
});
test("kill switch verdict never fake-passes while gated", () => {
  assert.ok(killSwitchVerdict(KILL_SWITCH_STEPS.map(() => true), false).includes("NOT TESTABLE"));
  assert.ok(killSwitchVerdict(KILL_SWITCH_STEPS.map(() => true), true).includes("All steps"));
});
test("speed recommendations", () => {
  assert.ok(speedRecommendations({ latencyMs: 120, protocol: "openvpn", mtu: 1500, dnsMs: 90, hops: 2 }).length >= 4);
  assert.ok(speedRecommendations({ latencyMs: 20, protocol: "wireguard", mtu: 1420, dnsMs: 10, hops: 1 })[0].includes("fast already"));
});
test("wireguard import parse + script hook refusal", () => {
  const good = "[Interface]\nPrivateKey = abc=\nAddress = 10.66.66.2/32\nDNS = 1.1.1.1\n[Peer]\nPublicKey = def=\nAllowedIPs = 0.0.0.0/0, ::/0\nEndpoint = home.example.com:51820";
  const r = parseWireGuardImport(good);
  assert.ok(r.ok && r.fullTunnel && r.endpoint.endsWith(":51820"));
  assert.equal(parseWireGuardImport(good + "\nPostUp = evil").ok, false);
  assert.equal(parseWireGuardImport("hello").ok, false);
});
test("benchmark verdict honest", () => {
  assert.ok(benchmarkVerdict({}).includes("keep the paid VPN"));
  const all = Object.fromEntries(BENCHMARK.map(b => [b.id, true]));
  assert.ok(benchmarkVerdict(all).includes("cancelling"));
  assert.deepEqual(Object.keys(STRINGS4.en).sort(), Object.keys(STRINGS4.es).sort());
  assert.ok(t4("es", "earnings").length > 3);
});
test("backend anonymous accounts", () => {
  const store = createStore();
  const { accountNumber } = createAccount(store);
  assert.ok(validAccountNumber(accountNumber));
  assert.ok(verifyAccount(store, accountNumber).ok);
  assert.equal(verifyAccount(store, "0000 0000 0000 0000").ok, false);
  assert.equal(verifyAccount(store, "123").ok, false);
  // stored key is a hash, never the number itself
  assert.ok(![...store.accounts.keys()].some(k => k.includes(accountNumber.replace(/\D/g, ""))));
  const h = health(store);
  assert.ok(h.ok && h.payments === "not-open" && h.directorySample);
  assert.ok(SAMPLE_DIRECTORY.every(l => l.sample && l.host === null));
});
test("backend rate limiter", () => {
  const allow = makeRateLimiter(2, 60000);
  assert.ok(allow("1.2.3.4", 0) && allow("1.2.3.4", 1));
  assert.equal(allow("1.2.3.4", 2), false);
  assert.ok(allow("1.2.3.4", 61000));
});
import { TRANSPORTS, sanitizeDevices, DAITA_NOTE } from "../../src/lib/enhance4.ts";
test("mullvad gap: transports + device cap", () => {
  assert.ok(TRANSPORTS.length >= 4);
  assert.equal(sanitizeDevices(["a","b","c","d","e","f","a"]).length, 5);
  assert.ok(DAITA_NOTE.includes("nothing is padded yet"));
});
