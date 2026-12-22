import test from "node:test"; import assert from "node:assert";
import { readFileSync } from "node:fs";
import { parseSsDetailed, buildSsLocalConfig, parseXrayUri, buildXrayConfig,
  parseHysteria2Detailed, buildHysteriaYaml, validateProxyUri, proxyKindForUri,
  METHODS_MATRIX, GUIDE_METHODS, PROXY_PORTS } from "../../src/lib/methods3.ts";
import { validateImport, detectImportKind } from "../../src/lib/freetunnels.ts";

const UUID = "123e4567-e89b-12d3-a456-426614174000";
const ssKey = "ss://" + Buffer.from("aes-256-gcm:s3cret-password").toString("base64") + "@host.example.com:8388#mine";

test("shadowsocks: SIP002/plain/legacy parse, weak/plugin refused, config built", () => {
  const v = parseSsDetailed(ssKey);
  assert.ok(v.ok && v.method === "aes-256-gcm" && v.host === "host.example.com" && v.port === 8388);
  assert.ok(parseSsDetailed("ss://chacha20-ietf-poly1305:pw123456@h.example.com:443").ok);
  const legacy = "ss://" + Buffer.from("aes-128-gcm:pw123456@h.example.com:8388").toString("base64");
  assert.ok(parseSsDetailed(legacy).ok);
  assert.ok(!parseSsDetailed("ss://" + Buffer.from("rc4-md5:pw@h.example.com:8388").toString("base64")).ok);
  assert.ok(!parseSsDetailed(ssKey.replace("#mine", "/?plugin=obfs-local%3Bobfs%3Dhttp")).ok, "plugin refused");
  const built = buildSsLocalConfig(ssKey);
  assert.ok(built.ok && built.config.local_port === 1080 && built.config.mode === "tcp_and_udp");
  const verdict = validateProxyUri(ssKey);
  assert.ok(verdict.ok && verdict.kind === "shadowsocks" && !verdict.detail.includes("s3cret"));
});

test("xray: vless reality/vmess/trojan parse+config, none/insecure refused", () => {
  const vless = `vless://${UUID}@host.example.com:443?security=reality&pbk=PUBKEY123&sid=ab12&sni=www.example.com&flow=xtls-rprx-vision&type=tcp#mine`;
  const v = parseXrayUri(vless);
  assert.ok(v.ok && v.protocol === "vless" && v.security === "reality");
  const built = buildXrayConfig(vless);
  assert.ok(built.ok);
  assert.equal(built.config.inbounds[0].port, PROXY_PORTS.xray.socks);
  assert.equal(built.config.outbounds[0].streamSettings.realitySettings.publicKey, "PUBKEY123");
  assert.ok(!JSON.stringify(built.summary).includes(UUID), "summary hides credential");
  assert.ok(!parseXrayUri(`vless://${UUID}@host.example.com:443?security=none`).ok);
  assert.ok(!parseXrayUri(`vless://${UUID}@host.example.com:443?security=reality`).ok, "reality needs pbk");
  assert.ok(!parseXrayUri(`vless://${UUID}@host.example.com:443?security=tls&allowInsecure=1`).ok);
  const vmess = "vmess://" + Buffer.from(JSON.stringify(
    { v: "2", add: "vm.example.com", port: "443", id: UUID, aid: "0", scy: "auto", net: "ws", tls: "tls", sni: "vm.example.com", path: "/ws", host: "vm.example.com" })).toString("base64");
  const vm = buildXrayConfig(vmess);
  assert.ok(vm.ok && vm.summary.protocol === "vmess" && vm.config.outbounds[0].streamSettings.wsSettings.path === "/ws");
  const trojan = buildXrayConfig("trojan://long-password@tr.example.com:443?sni=tr.example.com");
  assert.ok(trojan.ok && trojan.summary.protocol === "trojan");
  assert.ok(!parseXrayUri("trojan://short@tr.example.com:443").ok);
});

test("hysteria2: parse+yaml, insecure refused, salamander kept", () => {
  const uri = "hysteria2://long-password@hy.example.com:443?sni=hy.example.com";
  const v = parseHysteria2Detailed(uri);
  assert.ok(v.ok && v.host === "hy.example.com" && v.sni === "hy.example.com");
  const built = buildHysteriaYaml(uri);
  assert.ok(built.ok && built.yaml.includes("insecure: false") && built.yaml.includes("127.0.0.1:10809"));
  assert.ok(!built.summary || !JSON.stringify(built.summary).includes("long-password"));
  assert.ok(!parseHysteria2Detailed(uri + "&insecure=1").ok);
  assert.ok(buildHysteriaYaml(uri + "&obfs=salamander&obfs-password=obfspw").yaml.includes("salamander"));
});

test("validateImport routes proxy links to bundled engines, tuic honest", () => {
  assert.equal(detectImportKind("vmess://abc"), "proxy-uri");
  assert.equal(detectImportKind("trojan://x"), "proxy-uri");
  const ss = validateImport(ssKey);
  assert.ok(ss.ok && ss.connectVia === "proxyStart:shadowsocks" && !ss.detail.includes("s3cret"));
  const vless = validateImport(`vless://${UUID}@host.example.com:443?security=reality&pbk=PK123`);
  assert.ok(vless.ok && vless.connectVia === "proxyStart:xray");
  const hy = validateImport("hysteria2://long-password@hy.example.com:443?sni=hy.example.com");
  assert.ok(hy.ok && hy.connectVia === "proxyStart:hysteria");
  const tuic = validateImport(`tuic://${UUID}:long-password@tu.example.com:443`);
  assert.ok(tuic.ok && tuic.connectVia === null && /No TUIC engine/.test(tuic.detail));
  assert.equal(proxyKindForUri("https://example.com"), null);
});

test("methods matrix is test-enforced against real IPC handlers + bundling", () => {
  const pipe = readFileSync(new URL("../../service/Wicked.Core/Ipc/WickedPipeServer.cs", import.meta.url), "utf8");
  const main = readFileSync(new URL("../../electron/main.cjs", import.meta.url), "utf8");
  const preload = readFileSync(new URL("../../electron/preload.cjs", import.meta.url), "utf8");
  const ci = readFileSync(new URL("../../ci/windows-build.yml", import.meta.url), "utf8");
  for (const m of METHODS_MATRIX) {
    if (m.wiring === "fully-wired") {
      assert.ok(m.ipc, `${m.id} fully-wired needs ipc`);
      assert.ok(pipe.includes(`case "${m.ipc}":`), `${m.id}: service handler ${m.ipc}`);
    }
    if (m.wiring === "guide") assert.ok(!m.ipc, `${m.id} guide must not claim ipc`);
  }
  // Proxy chain: preload -> main channel -> service command -> bundled exe.
  for (const s of ["proxyStart", "proxyStatus", "proxyStop"]) assert.ok(preload.includes(s), `preload ${s}`);
  for (const s of ["wicked:proxy-start", "wicked:proxy-status", "wicked:proxy-stop"])
    assert.ok(main.includes(s), `main ${s}`);
  for (const exe of ["sslocal.exe", "xray.exe", "hysteria.exe", "openvpn.exe", "amneziawg.exe", "tor.exe", "wireguard.exe"])
    assert.ok(ci.includes(exe), `CI bundles ${exe}`);
  const svc = readFileSync(new URL("../../service/Wicked.Core/Engine/ExternalLayers.cs", import.meta.url), "utf8");
  for (const s of ["StartProxyAsync", "ProbeSocksAsync", "BuildSsLocalConfig", "BuildXrayConfig",
                   "BuildHysteriaYaml", "StopProxy", "IDisposable"])
    assert.ok(svc.includes(s), `service ${s}`);
  assert.ok(GUIDE_METHODS.length >= 6);
  const panel = readFileSync(new URL("../../src/app/Methods3Panel.tsx", import.meta.url), "utf8");
  for (const s of ["proxyStart", "proxyStatus", "proxyStop", "METHODS_MATRIX", "GUIDE_METHODS"])
    assert.ok(panel.includes(s), `panel wires ${s}`);
  const chooser = readFileSync(new URL("../../src/app/FreeConnectPanel.tsx", import.meta.url), "utf8");
  assert.ok(chooser.includes("proxyStart:"), "chooser dispatches proxy engines");
});
