import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { allowedIpsCoverage, allowedIpsExcluding, LAN_BYPASS_ALLOWED_IPS }
  from "../../src/lib/connection-options.ts";
import { parseWireGuardConfig } from "../../src/lib/vpn-core.ts";
import { auditTunnelConfig } from "../../src/lib/tunnel.ts";
const read = p => readFileSync(new URL("../../" + p, import.meta.url), "utf8");

// v0.8.10: v0.8.9 TCP test on John's PC failed "Invalid WireGuard
// config: AllowedIPs must include 0.0.0.0/0 (full tunnel)" — the
// v0.8.8 split rewrite removed literal ::/0, and the validator's
// bypass-set check required literal ::/0. Validator now measures
// union coverage, split routes included.
test("split full coverage accepted: /1+/1 both families", () => {
  const c = allowedIpsCoverage("0.0.0.0/1, 128.0.0.0/1, ::/1, 8000::/1");
  assert.equal(c.ipv4Full, true); assert.equal(c.ipv6Full, true);
  assert.equal(c.fullTunnel, true);
  const lit = allowedIpsCoverage("0.0.0.0/0, ::/0");
  assert.equal(lit.ipv4Full, true); assert.equal(lit.ipv6Full, true);
});

test("generated TCP and LAN rewrites pass as full tunnel", () => {
  // TCP mode: 0.0.0.0/0 minus server /32 + split IPv6
  const tcp = allowedIpsCoverage(allowedIpsExcluding("74.208.225.26"));
  assert.equal(tcp.ipv6Full, true);
  assert.ok(tcp.ipv4Fraction > 0.999999);
  assert.equal(tcp.fullTunnel, true);
  // LAN bypass alone (also broken before: no literal ::/0)
  const lan = allowedIpsCoverage(LAN_BYPASS_ALLOWED_IPS);
  assert.equal(lan.ipv6Full, true);
  assert.ok(lan.ipv4Fraction >= 0.99 && lan.ipv4Fraction < 1);
  assert.equal(lan.fullTunnel, true);
  // TCP + LAN combined
  const both = allowedIpsCoverage(allowedIpsExcluding("74.208.225.26", LAN_BYPASS_ALLOWED_IPS));
  assert.equal(both.fullTunnel, true);
});

test("overlaps cannot fake coverage; split tunnel still rejected", () => {
  // Same half twice sums to 100% but union is 50%
  const fake = allowedIpsCoverage("0.0.0.0/1, 0.0.0.0/1, ::/1, 8000::/1");
  assert.equal(fake.ipv4Fraction, 0.5);
  assert.equal(fake.fullTunnel, false);
  assert.equal(allowedIpsCoverage("10.0.0.0/8, ::/0").fullTunnel, false);
  assert.equal(allowedIpsCoverage("0.0.0.0/1, ::/1").fullTunnel, false);
  // Near-full IPv4 without full IPv6 is not a bypass set
  assert.equal(allowedIpsCoverage(allowedIpsExcluding("74.208.225.26")
    .replace(", ::/1, 8000::/1", "")).fullTunnel, false);
});

test("TS parsers/audit accept split config", () => {
  const KEY = "A".repeat(43) + "=";
  const cfg = `[Interface]\nPrivateKey = ${KEY}\nAddress = 10.8.0.2/32\nDNS = 1.1.1.1\nMTU = 1280\n[Peer]\nPublicKey = ${KEY}\nEndpoint = 127.0.0.1:51821\nAllowedIPs = ${allowedIpsExcluding("74.208.225.26")}\nPersistentKeepalive = 25`;
  const r = parseWireGuardConfig(cfg);
  assert.equal(r.ok, true, r.errors.join(" "));
  assert.equal(r.summary.fullTunnel, true);
  assert.deepEqual(auditTunnelConfig(cfg), { ok: true, issues: [] });
});

test("C# validator mirrors union coverage, no literal ::/0 requirement", () => {
  const cs = read("service/Wicked.Core/Engine/WireGuardConfig.cs");
  assert.match(cs, /UnionFraction\(ipv4Intervals, 32\)/);
  assert.match(cs, /UnionFraction\(ipv6Intervals, 128\)/);
  assert.match(cs, /bypassSet = hasIpv6DefaultRoute && ipv4Fraction >= 0\.99/);
  assert.ok(!cs.includes("AllowedIPs must include 0.0.0.0/0"),
    "old rejecting message gone");
  assert.match(cs, /AllowedIPs must cover all IPv4/);
});

test("version 0.8.10", () => {
  assert.equal(JSON.parse(read("package.json")).version, "0.8.10");
  assert.match(read("src/app/App.tsx"), /BETA v0\.8\.10/);
});
