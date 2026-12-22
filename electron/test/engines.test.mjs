import test from "node:test"; import assert from "node:assert";
import { readFileSync } from "node:fs";
import { BRIDGE_PRESETS, DETECTABLE_APPS, ENGINE_PINS, WARP_ACTIONS,
  bridgePluginLines, parseAppsDetect, parseEnginesStatus,
  parseWarpActionResult, validateBridgeLines } from "../../src/lib/engines.ts";

const FP = "A".repeat(40);
test("bridges: multi-line snowflake/obfs4/webtunnel validate, injection refused", () => {
  const ok = validateBridgeLines(
    `snowflake 192.0.2.3:80 ${FP} url=https://snowflake-broker.torproject.net/\n` +
    `Bridge obfs4 1.2.3.4:443 ${FP} cert=abc iat-mode=0\n` +
    `webtunnel [2001:db8::1]:443 ${FP} url=https://example.com/`);
  assert.equal(ok.ok, true, ok.errors.join(";"));
  assert.deepEqual(ok.transports, ["snowflake", "obfs4", "webtunnel"]);
  assert.equal(validateBridgeLines("obfs4 1.2.3.4:443 x; rm -rf").ok, false);
  assert.equal(validateBridgeLines("bogus 1.2.3.4:443 " + FP).ok, false);
  assert.equal(validateBridgeLines("").ok, false);
  assert.ok(BRIDGE_PRESETS.some(b => b.id === "snowflake"));
  const plugins = bridgePluginLines(ok.transports);
  assert.ok(plugins.some(l => l.includes("snowflake-client.exe")));
  assert.ok(plugins.some(l => l.includes("lyrebird.exe") && l.includes("obfs4,webtunnel")));
});
test("warp actions: official cli only, result never faked", () => {
  assert.equal(WARP_ACTIONS.connect, "warp-cli connect");
  assert.match(WARP_ACTIONS.note, /never resold/);
  assert.equal(parseWarpActionResult("connected").proven, true);
  assert.equal(parseWarpActionResult("not-installed").proven, false);
  assert.equal(parseWarpActionResult("garbage").state, "unknown");
});
test("psiphon/lantern detection parse + honest notes", () => {
  const parsed = parseAppsDetect("psiphon:installed,lantern:not-found,tailscale:installed");
  assert.deepEqual(parsed.slice(0, 2),
    [{ id: "psiphon", installed: true }, { id: "lantern", installed: false }]);
  assert.equal(parsed.find(a => a.id === "tailscale").installed, true);
  assert.ok(DETECTABLE_APPS.length >= 14, `detectable ${DETECTABLE_APPS.length}`);
  assert.ok(DETECTABLE_APPS.every(a => /never|official/i.test(a.note)));
});
test("engines pinned in lib + CI, status parse", () => {
  const ci = readFileSync(new URL("../../ci/windows-build.yml", import.meta.url), "utf8");
  for (const e of ENGINE_PINS) {
    assert.match(e.sha256, /^[0-9a-f]{64}$/);
    assert.ok(ci.includes(e.sha256), `${e.id} pin in CI`);
    assert.ok(ci.includes(e.url), `${e.id} url in CI`);
  }
  assert.deepEqual(parseEnginesStatus("shadowsocks:bundled,xray:bundled,hysteria:missing")
    .map(e => e.bundled), [true, true, false]);
});
test("service/electron wiring: warp connect, bridges, detect, engines", () => {
  const svc = readFileSync(new URL("../../service/Wicked.Core/Engine/ExternalLayers.cs", import.meta.url), "utf8");
  const ipc = readFileSync(new URL("../../service/Wicked.Core/Ipc/WickedPipeServer.cs", import.meta.url), "utf8");
  const pre = readFileSync(new URL("../../electron/preload.cjs", import.meta.url), "utf8");
  for (const c of ["warp-connect", "warp-disconnect", "tor-start-bridges", "apps-detect", "engines-status"])
    assert.ok(ipc.includes(`case "${c}"`), c);
  assert.ok(svc.includes("ValidateBridgeLines") && svc.includes("UseBridges 1"));
  assert.ok(svc.includes('"status" or "connect" or "disconnect"')); // fixed allowlist
  assert.ok(!svc.includes("Environment.GetEnvironmentVariable(\"PATH\")"));
  for (const f of ["warpConnect", "warpDisconnect", "torStartBridges", "appsDetect", "enginesStatus"])
    assert.ok(pre.includes(f), f);
});
