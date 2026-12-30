import test from "node:test"; import assert from "node:assert";
import { readFileSync } from "node:fs";
import { METHOD_PINS, NATIVE_METHODS, GAP_LIST, checkOpenVpnConnect,
  parseAmneziaWgConfig, checkNativeConnect, parseMethodState,
  parseNativeResult } from "../../src/lib/methods2.ts";

const KEY = "A".repeat(43) + "=";
const AWG = `[Interface]\nPrivateKey = ${KEY}\nAddress = 10.8.0.2/32\nJc = 4\nJmin = 40\nJmax = 70\nS1 = 15\nS2 = 15\nH1 = 1\nH2 = 2\nH3 = 3\nH4 = 4\n[Peer]\nPublicKey = ${KEY}\nEndpoint = vpn.example.com:51820\nAllowedIPs = 0.0.0.0/0, ::/0\n`;
const OVPN = "client\nremote vpn.example.com 1194\nproto udp\n<ca>\nCERT\n</ca>\n";

test("openvpn gate: valid ok, hooks/TAP-DCO/oversize refused", () => {
  assert.equal(checkOpenVpnConnect(OVPN).ok, true);
  assert.equal(checkOpenVpnConnect(OVPN + "up /tmp/evil.sh\n").ok, false);
  assert.equal(checkOpenVpnConnect(OVPN + "windows-driver tap-windows6\n").ok, false);
  assert.equal(checkOpenVpnConnect("x".repeat(12001)).ok, false);
  assert.equal(checkOpenVpnConnect("client\n").ok, false);
});
test("amneziawg: params validated, secrets never echoed, hooks refused", () => {
  const ok = parseAmneziaWgConfig(AWG);
  assert.equal(ok.ok, true, ok.error); assert.equal(ok.fullTunnel, true);
  assert.equal(ok.params.Jc, 4); assert.ok(!JSON.stringify(ok).includes(KEY));
  assert.equal(parseAmneziaWgConfig(AWG.replace("Jmin = 40", "Jmin = 90")).ok, false); // Jmin>Jmax
  assert.equal(parseAmneziaWgConfig(AWG.replace("H2 = 2", "H2 = 1")).ok, false); // dup H
  assert.equal(parseAmneziaWgConfig(AWG + "PostUp = evil\n").ok, false);
  assert.equal(parseAmneziaWgConfig(AWG.replace("Jc = 4", "Jc = 999")).ok, false);
});
test("native ikev2/sstp: validation + honest result parse", () => {
  assert.equal(checkNativeConnect("ikev2", "vpn.example.com", "john", "pw").ok, true);
  assert.equal(checkNativeConnect("sstp", "vpn.example.com", "john", "pw").connectionName, "WickedSSTP");
  assert.equal(checkNativeConnect("l2tp", "vpn.example.com", "john", "pw").ok, false);
  assert.equal(checkNativeConnect("ikev2", "bad host;rm", "john", "pw").ok, false);
  assert.equal(checkNativeConnect("ikev2", "vpn.example.com", "a b", "pw").ok, false);
  assert.equal(checkNativeConnect("ikev2", "vpn.example.com", "john", "").ok, false);
  assert.equal(parseNativeResult("connected").proven, true);
  assert.equal(parseNativeResult("garbage").proven, false);
  assert.equal(parseMethodState("ready").proven, true);
  assert.equal(parseMethodState("starting").proven, false);
  assert.ok(NATIVE_METHODS.every(m => /Windows/.test(m.note)));
});
test("pins in lib + CI; gap list complete and honest", () => {
  const ci = readFileSync(new URL("../../ci/windows-build.yml", import.meta.url), "utf8");
  for (const m of METHOD_PINS) {
    assert.match(m.sha256, /^[0-9a-f]{64}$/);
    assert.ok(ci.includes(m.sha256) && ci.includes(m.url), m.id);
  }
  for (const id of ["exe-proof", "workflow-paste", "first-server", "backend-live",
    "kill-switch", "benchmark", "payments", "legal", "signing"])
    assert.ok(GAP_LIST.some(g => g.id === id), id);
  assert.ok(GAP_LIST.every(g => g.need && g.owner && g.blocks));
});
test("service/electron wiring: openvpn, amnezia, native; password via env", () => {
  const svc = readFileSync(new URL("../../service/Wicked.Core/Engine/ExternalLayers.cs", import.meta.url), "utf8");
  const ipc = readFileSync(new URL("../../service/Wicked.Core/Ipc/WickedPipeServer.cs", import.meta.url), "utf8");
  const pre = readFileSync(new URL("../../electron/preload.cjs", import.meta.url), "utf8");
  const app = readFileSync(new URL("../../src/app/App.tsx", import.meta.url), "utf8");
  for (const c of ["openvpn-start", "openvpn-status", "openvpn-stop", "amnezia-start",
    "amnezia-status", "amnezia-stop", "native-connect", "native-status", "native-disconnect"])
    assert.ok(ipc.includes(`case "${c}"`), c);
  assert.ok(svc.includes("Initialization Sequence Completed"));
  assert.ok(svc.includes("latest-handshakes") && svc.includes("/installtunnelservice"));
  assert.ok(svc.includes("WICKED_NATIVE_PW")); // password via env, not cmdline
  assert.ok(svc.includes("windows-driver wintun") && svc.includes("script-security"));
  for (const f of ["openVpnStart", "amneziaStart", "nativeConnect"]) assert.ok(pre.includes(f), f);
  assert.ok(app.includes("<Methods2Panel") && app.includes("0.8.10"));
});
