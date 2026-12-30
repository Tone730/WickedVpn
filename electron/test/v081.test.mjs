import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = p => readFileSync(new URL("../../" + p, import.meta.url), "utf8");
const engine = read("service/Wicked.Core/Engine/WireGuardTunnelEngine.cs");
const pipe = read("service/Wicked.Core/Ipc/WickedPipeServer.cs");
const main = read("electron/main.cjs");
const panel = read("src/app/SimpleConnectPanel.tsx");
const installer = read("build/installer.nsh");
const pkg = JSON.parse(read("package.json"));

test("v0.8.7 adapter proof is exact-alias only (Mullvad NIC cannot satisfy wait)", () => {
  const proof = engine.slice(engine.indexOf("LuidFromNetworkInterfaces"), engine.indexOf("WgShowsTunnelAsync"));
  assert.ok(!proof.includes('Description.Contains("WireGuard"'));
  assert.ok(!proof.includes("Name.StartsWith(tunnelName"));
  assert.match(engine, /string\.Equals\(nic\.Name, tunnelName/);
});
test("v0.8.7 diagnostics reach UI: 4000-char detail, detail on connect-wireguard", () => {
  assert.match(pipe, /msg\.Length > 4000/);
  assert.match(pipe, /"HANDSHAKE_TIMEOUT", SafeDetail\(ex\)/);
  assert.match(pipe, /WIREGUARD_CONNECT_FAILED", SafeDetail\(ex\)/);
});
test("v0.8.7 disconnect always runs; status reconciles after restart", () => {
  assert.ok(!pipe.includes("Phase is ConnectionPhase.Connected or ConnectionPhase.Connecting or ConnectionPhase.Faulted)\n                        await wireGuardEngine.DisconnectAsync"));
  assert.match(engine, /reconcile after a WickedCore restart/);
});
test("v0.8.7 timeouts coherent: pipe 240s, electron provision 250s", () => {
  assert.match(pipe, /FromSeconds\(240\)/);
  assert.match(main, /250000/);
  assert.ok(!main.includes("115000"));
});
test("v0.8.7 account race + vault only after backend accepts", () => {
  assert.match(panel, /savedNow/);
  const saveAt = pipe.indexOf("SaveAccount(digits)");
  const provisionAt = pipe.indexOf("ProvisionConfigAsync(");
  assert.ok(provisionAt > 0 && saveAt > provisionAt);
});
test("v0.8.7 gateway pin only when kill switch on", () => {
  assert.match(engine, /useKillSwitch\s*\n?\s*\? await ResolveGatewayEndpointsAsync/);
});
test("v0.8.7 installer uninstall removes tunnels + config", () => {
  assert.match(installer, /uninstalltunnelservice WickedVPN/);
  assert.match(installer, /uninstalltunnelservice WickedHomeServer/);
  assert.match(installer, /SetShellVarContext all/);
});
test("version 0.8.7 distinguishable", () => { assert.equal(pkg.version, "0.8.10"); });
test("v0.8.7 build66: RequestTimeout declaration terminates before comment", () => {
  const pipe = read("service/Wicked.Core/Ipc/WickedPipeServer.cs");
  assert.ok(pipe.includes("TimeSpan.FromSeconds(240);"));
  assert.ok(!pipe.includes("TimeSpan.FromSeconds(240) //"));
});
