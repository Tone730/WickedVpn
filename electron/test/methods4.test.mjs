import test from "node:test"; import assert from "node:assert";
import { readFileSync } from "node:fs";
import { EXPAND_CATALOG, PINNED_ENGINES_V056, RELAY_PORTS, buildDnscryptToml,
  buildSingBoxTuicConfig, classifyCaptivePortal, ipv6LeakVerdict, nextFailover,
  parseChiselUri, parseNaiveUri, parseTuicUri, parseWstunnelUri, pickMtu,
  throughputMbps, validateRelayUri } from "../../src/lib/methods4.ts";
import { buildHysteriaYaml, parseHysteria2Detailed, METHODS_MATRIX } from "../../src/lib/methods3.ts";

const UUID = "123e4567-e89b-12d3-a456-426614174000";

test("wstunnel/chisel: parse own-server relays, plain/insecure refused", () => {
  const w = parseWstunnelUri("wss://vps.example.com:443?prefix=mysecret1");
  assert.ok(w.ok && w.host === "vps.example.com" && w.prefix === "mysecret1");
  assert.ok(!parseWstunnelUri("ws://vps.example.com:80").ok, "plain ws refused");
  assert.ok(!parseWstunnelUri("wss://vps.example.com:443?prefix=bad prefix!").ok);
  const c = parseChiselUri("https://john:password123@vps.example.com:8443");
  assert.ok(c.ok && c.port === 8443 && c.user === "john");
  assert.ok(!parseChiselUri("http://vps.example.com:8080").ok, "plain http refused");
  assert.ok(!parseChiselUri("https://john:short@vps.example.com").ok);
  assert.ok(validateRelayUri("wstunnel", "wss://vps.example.com").ok);
  assert.equal(RELAY_PORTS.wstunnel, 10812); assert.equal(RELAY_PORTS.chisel, 10813);
});

test("dnscrypt: allowlist toml on 5353, unknown resolver refused", () => {
  const v = buildDnscryptToml(["cloudflare", "evil-resolver"]);
  assert.ok(v.ok && v.toml.includes("127.0.0.1:5353") && v.toml.includes("require_dnssec = true"));
  assert.ok(!v.toml.includes("evil-resolver"));
  assert.ok(!buildDnscryptToml(["evil"]).ok);
  assert.ok(validateRelayUri("dnscrypt", "").ok);
});

test("tuic/naive: validate + sing-box export, insecure refused, no secret in summary", () => {
  const uri = `tuic://${UUID}:password123@vps.example.com:443?sni=vps.example.com`;
  const v = parseTuicUri(uri); assert.ok(v.ok && v.host === "vps.example.com");
  const built = buildSingBoxTuicConfig(uri);
  assert.ok(built.ok && built.config.outbounds[0].type === "tuic"
    && built.config.inbounds[0].listen_port === 10814);
  assert.ok(!JSON.stringify(built.summary).includes("password123"));
  assert.ok(!parseTuicUri(uri + "&allow_insecure=1").ok);
  assert.ok(parseNaiveUri("naive+https://john:password123@vps.example.com:443").ok);
  assert.ok(!parseNaiveUri("naive+http://john:password123@vps.example.com").ok);
});

test("hysteria2 port hopping mport wired into yaml, junk refused", () => {
  const uri = "hysteria2://password123@vps.example.com:443?sni=vps.example.com&mport=20000-30000";
  const v = parseHysteria2Detailed(uri);
  assert.ok(v.ok && v.mport === "20000-30000");
  const built = buildHysteriaYaml(uri);
  assert.ok(built.ok && built.yaml.includes("server: vps.example.com:20000-30000"));
  assert.ok(!parseHysteria2Detailed(uri.replace("20000-30000", "abc")).ok);
});

test("failover OFF default + anti-flap; measured tools honest", () => {
  const samples = [{ id: "a", ok: false }, { id: "b", ok: true }];
  assert.equal(nextFailover(["a", "b"], samples, { enabled: false, currentId: "a", failureStreak: 9 }).switchTo, null);
  assert.equal(nextFailover(["a", "b"], samples, { enabled: true, currentId: "a", failureStreak: 1 }).switchTo, null);
  assert.equal(nextFailover(["a", "b"], samples, { enabled: true, currentId: "a", failureStreak: 3 }).switchTo, "b");
  assert.equal(throughputMbps(1_000_000, 1000), 8);
  assert.equal(classifyCaptivePortal(204, ""), "open");
  assert.ok(classifyCaptivePortal(302, "").includes("captive"));
  assert.equal(pickMtu([{ size: 1500, ok: false }, { size: 1400, ok: true }]).mtu, 1400);
  assert.ok(ipv6LeakVerdict(true, true, false).includes("LEAK"));
  assert.ok(ipv6LeakVerdict(null, null, null).includes("unknown"));
});

test("catalog + pinned engines + CI/service wiring test-enforced", () => {
  assert.ok(EXPAND_CATALOG.length >= 20);
  for (const id of ["wstunnel", "chisel", "dnscrypt", "tuic", "naive", "brook", "gost",
    "singbox", "mtproto", "l2tp", "yggdrasil", "nebula", "easytier", "snowflake-webtunnel"])
    assert.ok(EXPAND_CATALOG.some(e => e.id === id), id);
  assert.ok(EXPAND_CATALOG.filter(e => e.wiring === "fully-wired").length >= 5);
  const ci = readFileSync(new URL("../../ci/windows-build.yml", import.meta.url), "utf8");
  const svc = readFileSync(new URL("../../service/Wicked.Core/Engine/ExternalLayers.cs", import.meta.url), "utf8");
  for (const e of PINNED_ENGINES_V056) {
    assert.ok(ci.includes(e.sha256) && ci.includes(e.url), e.id + " pinned in CI");
    assert.ok(svc.includes(e.id === "dnscrypt" ? "dnscrypt-proxy.exe" : e.id + ".exe"), e.id + " in service");
  }
  for (const id of ["wstunnel", "chisel", "dnscrypt"]) {
    const m = METHODS_MATRIX.find(x => x.id === id);
    assert.ok(m && m.wiring === "fully-wired" && m.ipc === "proxy-start", id + " matrix");
  }
  // VpnHood finished: provision/connect/status IPC + consent gate + vh: keys
  const pipe = readFileSync(new URL("../../service/Wicked.Core/Ipc/WickedPipeServer.cs", import.meta.url), "utf8");
  const engine = readFileSync(new URL("../../service/Wicked.Core/Engine/VpnHoodEngine.cs", import.meta.url), "utf8");
  const main = readFileSync(new URL("../../electron/main.cjs", import.meta.url), "utf8");
  assert.ok(pipe.includes('"vpnhood-provision"') && pipe.includes("DpapiAccessKeyProvider.Provision"));
  assert.ok(engine.includes("ConsentNoKillSwitch") && engine.includes("OwnVpnHoodTunnelAvailable"));
  assert.ok(main.includes("wicked:vpnhood-connect") && main.includes("CONSENT_REQUIRED"));
  assert.ok(main.includes('"wstunnel", "chisel", "dnscrypt"'), "relay kinds allowlisted in main");
  const vh = METHODS_MATRIX.find(x => x.id === "vpnhood");
  assert.ok(vh && vh.wiring === "fully-wired" && vh.ipc === "connect");
  const install = readFileSync(new URL("../../server/vpnhood/install.sh", import.meta.url), "utf8");
  assert.ok(install.includes("VpnHoodServer-linux.sh") && install.includes("vhserver gen"));
  const app = readFileSync(new URL("../../src/app/App.tsx", import.meta.url), "utf8");
  assert.ok(app.includes("<Methods4Panel") && app.includes("0.8.10"));
  assert.equal(JSON.parse(readFileSync("package.json", "utf8")).version, "0.8.10");
});
