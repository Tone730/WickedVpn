import test from "node:test"; import assert from "node:assert";
import { FREE_ROUTES, canSellOn, recommendFreeRoutes, classifyImportedConfig, STRINGS8 }
  from "../../src/lib/freeroutes.ts";

const KEY = "A".repeat(43) + "=";
const WG = `[Interface]\nPrivateKey = ${KEY}\nAddress = 10.2.0.2/32\nDNS = 10.2.0.1\n[Peer]\nPublicKey = ${KEY}\nEndpoint = nl-free.protonvpn.net:51820\nAllowedIPs = 0.0.0.0/0, ::/0\n`;

test("catalog: every route honest about card/sellable/tunnels", () => {
  assert.ok(FREE_ROUTES.length >= 12);
  for (const r of FREE_ROUTES) {
    assert.ok(r.limits.length > 20 && r.tosNote.length > 20, r.id);
    assert.match(r.url, /^https:\/\//);
  }
  const warp = FREE_ROUTES.find(r => r.id === "cloudflare-warp");
  assert.equal(warp.sellable, false); assert.equal(warp.tunnelsToday, false);
  assert.match(warp.tosNote, /prohibit/);
  const gate = FREE_ROUTES.find(r => r.id === "vpngate");
  assert.match(gate.limits, /LOGS/); assert.equal(gate.sellable, false);
});

test("canSellOn: third-party free never sellable, own-server stacks gated", () => {
  for (const id of ["proton-free","windscribe-free","vpngate","cloudflare-warp","tailscale-personal","oracle-free"])
    assert.equal(canSellOn(id).ok, false, id);
  assert.equal(canSellOn("outline-selfhost").ok, true);
  assert.match(canSellOn("outline-selfhost").reason, /resale allowed/);
  assert.equal(canSellOn("nope").ok, false);
});

test("recommendations match goal", () => {
  assert.equal(recommendFreeRoutes("replace-paid")[0].route.id, "proton-free");
  assert.equal(recommendFreeRoutes("no-card")[0].route.id, "home-server");
  assert.ok(recommendFreeRoutes("sell").every(r => r.route.sellable));
  assert.ok(recommendFreeRoutes("many-locations").length >= 3);
});

test("importer: Proton WireGuard config classified, secret never echoed", () => {
  const r = classifyImportedConfig(WG, "proton-nl.conf");
  assert.equal(r.ok, true); assert.equal(r.kind, "wireguard"); assert.equal(r.routeId, "proton-free");
  assert.equal(r.sellable, false);
  assert.ok(!r.summary.includes(KEY));
  assert.ok(r.warnings.some(w => /never resell/.test(w)));
});

test("importer: split tunnel + IPv6 leak warnings", () => {
  const split = WG.replace("AllowedIPs = 0.0.0.0/0, ::/0", "AllowedIPs = 10.0.0.0/8");
  assert.ok(classifyImportedConfig(split).warnings.some(w => /Not full-tunnel/.test(w)));
  const v4only = WG.replace(", ::/0", "");
  assert.ok(classifyImportedConfig(v4only).warnings.some(w => /IPv6/.test(w)));
});

test("importer: VPN Gate ovpn logs warning, script hooks refused", () => {
  const ovpn = "client\nremote public-vpn-1.opengw.net 1195\nproto udp\n<ca>\nX\n</ca>\nauth-user-pass\n";
  const r = classifyImportedConfig(ovpn, "vpngate.ovpn");
  assert.equal(r.ok, true); assert.equal(r.routeId, "vpngate");
  assert.ok(r.warnings.some(w => /logs kept 3\+ months/.test(w)));
  const evil = ovpn + "up /tmp/evil.sh\n";
  assert.equal(classifyImportedConfig(evil, "vpngate.ovpn").ok, false);
});

test("importer: Outline ss:// + Amnezia vpn:// + unknown", () => {
  const ss = "ss://" + Buffer.from("aes-256-gcm:secretpw").toString("base64") + "@203.0.113.5:8388#mine";
  const r = classifyImportedConfig(ss);
  assert.equal(r.ok, true); assert.equal(r.kind, "outline-ss");
  assert.ok(!r.summary.includes("secretpw"));
  const am = classifyImportedConfig("vpn://" + "A".repeat(120));
  assert.equal(am.ok, true); assert.equal(am.kind, "amnezia");
  assert.equal(classifyImportedConfig("hello world").ok, false);
  assert.equal(classifyImportedConfig("").ok, false);
});

test("EN/ES parity", () => {
  assert.deepEqual(Object.keys(STRINGS8.en).sort(), Object.keys(STRINGS8.es).sort());
});
