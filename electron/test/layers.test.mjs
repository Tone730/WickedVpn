import test from "node:test"; import assert from "node:assert";
import { DEFAULT_STACK, ENGINE_PLAN, HIDE_METHODS, TOR_BUNDLE_PLAN, buildStack, canSellLayer,
  generateDnscryptToml, generateTorrc, parseWarpStatus, validateBridgeLine, validateDnsStamp,
  validateHysteria2Url, validateOnionAddress, validateSocksUrl } from "../../src/lib/layers.ts";

test("catalog: only wireguard tunnels today; third-party never sellable", () => {
  assert.deepEqual(HIDE_METHODS.filter(m => m.status === "tunnels-today").map(m => m.id), ["wireguard"]);
  for (const id of ["tor", "warp", "i2p", "lokinet", "nym", "dnscrypt"]) assert.equal(canSellLayer(id), false, id);
  for (const id of ["wireguard", "shadowsocks", "vless", "hysteria2"]) assert.equal(canSellLayer(id), true, id);
  assert.ok(HIDE_METHODS.every(m => m.tos.length > 20 && m.url.startsWith("https://")));
});
test("tor bridges: obfs4 ok, injection + unknown transport refused", () => {
  const fp = "A".repeat(40);
  assert.equal(validateBridgeLine(`obfs4 1.2.3.4:443 ${fp} cert=xyz iat-mode=0`).ok, true);
  assert.equal(validateBridgeLine("snowflake 192.0.2.3:80").ok, true);
  assert.equal(validateBridgeLine("obfs4 1.2.3.4:443; rm -rf /").ok, false);
  assert.equal(validateBridgeLine("eviltransport 1.2.3.4:443").ok, false);
  assert.equal(validateBridgeLine("obfs4 not-an-address").ok, false);
});
test("onion: v3 ok, v2 rejected, garbage rejected", () => {
  assert.equal(validateOnionAddress("a".repeat(56) + ".onion").ok, true);
  assert.equal(validateOnionAddress("a".repeat(16) + ".onion").ok, false);
  assert.equal(validateOnionAddress("example.com").ok, false);
});
test("torrc: client-only, socks/dns loopback, bridges + exit country validated", () => {
  const t = generateTorrc({ bridges: [`webtunnel 1.2.3.4:443 ${"B".repeat(40)} url=https://x/`], exitCountry: "nl" });
  assert.equal(t.ok, true);
  assert.match(t.torrc, /ClientOnly 1/); assert.match(t.torrc, /SocksPort 127\.0\.0\.1:9050/);
  assert.match(t.torrc, /UseBridges 1/); assert.match(t.torrc, /ExitNodes \{nl\}/);
  assert.doesNotMatch(t.torrc, /ExitRelay|ORPort/);
  assert.equal(generateTorrc({ socksPort: 80 }).ok, false);
  assert.equal(generateTorrc({ bridges: ["obfs4 bad;evil"] }).ok, false);
  assert.ok(TOR_BUNDLE_PLAN.some(s => /signature/i.test(s)));
});
test("warp: parse official client states, never fake connected", () => {
  assert.equal(parseWarpStatus("Status update: Connected\nMode: Warp").state, "connected");
  assert.equal(parseWarpStatus("Status update: Disconnected").state, "disconnected");
  assert.equal(parseWarpStatus("'warp-cli' is not recognized as a command").state, "not-installed");
  assert.equal(parseWarpStatus("garbage").state, "unknown");
});
test("socks/hysteria/dnscrypt validators", () => {
  assert.equal(validateSocksUrl("socks5h://127.0.0.1:9050").ok, true);
  assert.match(validateSocksUrl("socks5://127.0.0.1:9050").warnings.join(), /leak/);
  assert.equal(validateSocksUrl("http://127.0.0.1:9050").ok, false);
  assert.equal(validateHysteria2Url("hysteria2://pass@host.example:443/?sni=x").ok, true);
  assert.equal(validateHysteria2Url("hysteria2://pass@host.example:443/?insecure=1").ok, false);
  assert.equal(validateDnsStamp("sdns://" + "A".repeat(40)).ok, true);
  assert.equal(validateDnsStamp("https://dns.example").ok, false);
  const toml = generateDnscryptToml();
  assert.equal(toml.ok, true); assert.match(toml.toml, /require_nolog = true/);
  assert.equal(generateDnscryptToml(["bad;name"]).ok, false);
});
test("stack builder: wg+tor anonymity steps, warp warning, duplicates/unknown refused", () => {
  assert.deepEqual(DEFAULT_STACK, ["wireguard"]);
  const s = buildStack(["wireguard", "tor"]);
  assert.equal(s.ok, true); assert.equal(s.sellable, false);
  assert.ok(s.anonymityEstimate > buildStack(["wireguard"]).anonymityEstimate);
  assert.match(s.steps.join(), /WireGuard first/);
  assert.match(buildStack(["warp", "tor"]).warnings.join(), /WARP/);
  assert.equal(buildStack(["tor", "tor"]).ok, false);
  assert.equal(buildStack(["nope"]).ok, false);
  assert.equal(buildStack([]).ok, false);
  assert.equal(buildStack(["wireguard", "shadowsocks"]).sellable, true);
});
test("engine plan: pinned binaries with licenses", () => {
  assert.deepEqual(ENGINE_PLAN.map(e => e.id),
    ["shadowsocks-rust", "xray-core", "hysteria", "dnscrypt-proxy"]);
  assert.ok(ENGINE_PLAN.every(e => /SHA-256/.test(e.step) && e.license.length > 2));
});
