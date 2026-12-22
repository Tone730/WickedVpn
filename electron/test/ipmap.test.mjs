import test from "node:test"; import assert from "node:assert";
import { parseIpLookup, pinFor, arcPath, ipHideVerdict, locationMatch, privacyVerdict,
  fastestServer, speedScore, speedTuning, parseProxyUri, EXTRA_METHODS, STRINGS7 } from "../../src/lib/ipmap.ts";

const NYC = { ip: "203.0.113.7", city: "New York", region: "New York", country_name: "United States",
  country_code: "US", latitude: 40.71, longitude: -74.01, org: "Example ISP", asn: "AS64500" };
const LON = { ip: "198.51.100.9", city: "London", region: "England", country: "United Kingdom",
  country_code: "GB", latitude: 51.51, longitude: -0.13, connection: { isp: "VPN Host", asn: 64501 } };

test("real lookup parsing: ipapi + ipwhois shapes, bogus refused", () => {
  const a = parseIpLookup(NYC, "ipapi"); assert.equal(a.city, "New York"); assert.equal(a.countryCode, "US");
  const b = parseIpLookup(LON, "ipwhois"); assert.equal(b.isp, "VPN Host"); assert.equal(b.asn, "AS64501");
  assert.equal(parseIpLookup({ error: true }, "x"), null);
  assert.equal(parseIpLookup({ success: false, ip: "1.2.3.4" }, "x"), null);
  assert.equal(parseIpLookup({ ip: "not-an-ip", latitude: 0, longitude: 0 }, "x"), null);
  assert.equal(parseIpLookup({ ip: "1.2.3.4", latitude: 999, longitude: 0 }, "x"), null);
  assert.equal(parseIpLookup(null, "x"), null);
});
test("map pin + arc: NYC pin west of London, arc is a path", () => {
  const a = pinFor(parseIpLookup(NYC, "ipapi")), b = pinFor(parseIpLookup(LON, "ipwhois"));
  assert.ok(a.x < b.x && b.y < a.y);
  assert.match(arcPath(a, b), /^M [\d.]+ [\d.]+ Q /);
});
test("before/after verdict: hidden only when IP actually changed while connected", () => {
  const before = parseIpLookup(NYC, "ipapi"), after = parseIpLookup(LON, "ipwhois");
  assert.equal(ipHideVerdict(before, after, true).verdict, "hidden");
  assert.equal(ipHideVerdict(before, before, true).verdict, "not-hidden");
  assert.equal(ipHideVerdict(null, after, true).verdict, "unknown");
  assert.equal(ipHideVerdict(before, after, false).verdict, "unknown");
  assert.equal(ipHideVerdict(before, null, true).verdict, "unknown");
});
test("location switch verification matches exit city/country", () => {
  const after = parseIpLookup(LON, "ipwhois");
  assert.equal(locationMatch(after, { city: "London", country: "United Kingdom" }).match, true);
  assert.equal(locationMatch(after, { city: "Tokyo", country: "Japan" }).match, false);
  assert.equal(locationMatch(null, { city: "London", country: "United Kingdom" }).match, null);
});
test("privacy verdict: no fake pass, points only for proven checks", () => {
  const none = privacyVerdict({ ip: "unknown", dns: "not-run", webrtc: "not-run", ipv6: "not-run", killSwitchProven: false });
  assert.equal(none.score, 0);
  const full = privacyVerdict({ ip: "hidden", dns: "pass", webrtc: "pass", ipv6: "pass", killSwitchProven: true });
  assert.equal(full.score, 100); assert.equal(full.grade, "Strong");
  const leak = privacyVerdict({ ip: "hidden", dns: "leak", webrtc: "pass", ipv6: "pass", killSwitchProven: false });
  assert.equal(leak.score, 70); assert.ok(leak.lines.some(l => l.includes("DNS LEAK")));
});
test("fastest server: latency+load, down excluded, sample flagged", () => {
  const list = [
    { id: "a", city: "Far", country: "X", latencyMs: 180, loadPct: 5 },
    { id: "b", city: "NearBusy", country: "X", latencyMs: 20, loadPct: 90 },
    { id: "c", city: "NearFree", country: "X", latencyMs: 30, loadPct: 10 },
    { id: "d", city: "Down", country: "X", latencyMs: 1, loadPct: 0, status: "down" },
  ];
  const r = fastestServer(list); assert.equal(r.best.id, "c"); assert.equal(r.ranked.length, 3);
  assert.equal(speedScore(list[3]), Infinity);
  const sample = fastestServer([{ id: "s", city: "NYC", country: "US", latencyMs: 24, loadPct: 32, sample: true }]);
  assert.match(sample.note, /SAMPLE/);
});
test("speed tuning: MTU math + keepalive behind NAT/mobile", () => {
  assert.equal(speedTuning({}).mtu, 1420);
  assert.equal(speedTuning({ method: "openvpn" }).mtu, 1400);
  assert.equal(speedTuning({ mobile: true }).mtu, 1320);
  assert.equal(speedTuning({ nat: true }).keepalive, 25);
  assert.equal(speedTuning({}).keepalive, 0);
});
test("extra methods + proxy URI validation refuses insecure VLESS", () => {
  assert.ok(EXTRA_METHODS.length >= 6);
  const uuid = "123e4567-e89b-12d3-a456-426614174000";
  assert.ok(parseProxyUri(`vless://${uuid}@vpn.example.com:443?security=reality#x`).ok);
  assert.ok(!parseProxyUri(`vless://${uuid}@vpn.example.com:443?security=none`).ok);
  assert.ok(!parseProxyUri("vless://notuuid@vpn.example.com:443?security=tls").ok);
  assert.ok(parseProxyUri("hysteria2://longpassword@vpn.example.com:443").ok);
  assert.ok(!parseProxyUri("hysteria2://short@vpn.example.com:443").ok);
  assert.ok(parseProxyUri(`tuic://${uuid}:pass@vpn.example.com:443`).ok);
  assert.ok(!parseProxyUri("https://example.com").ok);
});
test("EN/ES string parity", () => {
  assert.deepEqual(Object.keys(STRINGS7.en).sort(), Object.keys(STRINGS7.es).sort());
});
