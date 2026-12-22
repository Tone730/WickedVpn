import test from "node:test"; import assert from "node:assert";
import { SAMPLE_LOCATIONS, rankLocations, validateDirectory, parseWireGuardConfig,
  generateAccountId, validAccountId, DEFAULT_VPN_SETTINGS, mergeVpnSettings } from "../../src/lib/vpn-core.ts";
test("sample locations labeled, residential+local present, ranking honest", () => {
  assert.ok(SAMPLE_LOCATIONS.every(l => l.sample && l.host === null));
  assert.ok(SAMPLE_LOCATIONS.some(l => l.kind === "residential"));
  assert.ok(SAMPLE_LOCATIONS.some(l => l.kind === "local"));
  const real = { ...SAMPLE_LOCATIONS[0], id:"real", sample:false, host:"vpn.example.com", port:51820, latencyMs:200 };
  assert.equal(rankLocations([SAMPLE_LOCATIONS[0], real])[0].id, "real"); // real beats sample
});
test("directory import validates real entries", () => {
  const ok = validateDirectory([{id:"a",country:"US",city:"NYC",code:"US",region:"Americas",kind:"own-server",host:"vpn.example.com",port:51820}]);
  assert.equal(ok.ok, true); assert.equal(ok.locations[0].sample, false);
  assert.equal(validateDirectory([{id:"a"}]).ok, false);
  assert.equal(validateDirectory("nope").ok, false);
});
const KEY = "A".repeat(43) + "=";
test("wireguard import parses, redacts private key, detects full tunnel", () => {
  const cfg = `[Interface]\nPrivateKey = ${KEY}\nAddress = 10.8.0.2/32\nDNS = 10.8.0.1\n[Peer]\nPublicKey = ${"B".repeat(43)+"="}\nEndpoint = vpn.example.com:51820\nAllowedIPs = 0.0.0.0/0, ::/0\nPersistentKeepalive = 25`;
  const r = parseWireGuardConfig(cfg);
  assert.equal(r.ok, true); assert.equal(r.summary.fullTunnel, true);
  assert.ok(!r.redacted.includes(KEY)); assert.equal(r.summary.endpoint, "vpn.example.com:51820");
  assert.equal(parseWireGuardConfig("[Interface]\nPrivateKey = nope").ok, false);
});
test("account id + settings defaults all off", () => {
  let i = 0; const id = generateAccountId(() => (i++ % 10) / 10);
  assert.ok(validAccountId(id)); assert.equal(validAccountId("123"), false);
  for (const [k,v] of Object.entries(DEFAULT_VPN_SETTINGS)) if (typeof v === "boolean") assert.equal(v, false, k);
  const m = mergeVpnSettings({ killSwitch:true, protocol:"bogus", mtu:10, evil:1 });
  assert.equal(m.killSwitch, true); assert.equal(m.protocol, "wireguard"); assert.equal(m.mtu, 0);
});
