import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { simpleConnectAction, SIMPLE_CHOICES, ts, plainError } from "../../src/lib/simpleconnect.ts";

const read = p => readFileSync(new URL("../../" + p, import.meta.url), "utf8");

test("simple connect: saved tunnel auto-connects, nothing saved opens 3 choices", () => {
  assert.equal(simpleConnectAction({ connected: false, transitioning: false, busy: false, hasSavedTunnel: true }), "auto-connect");
  assert.equal(simpleConnectAction({ connected: false, transitioning: false, busy: false, hasSavedTunnel: false }), "choose");
  assert.equal(simpleConnectAction({ connected: true, transitioning: false, busy: false, hasSavedTunnel: true }), "disconnect");
  assert.equal(simpleConnectAction({ connected: false, transitioning: true, busy: false, hasSavedTunnel: true }), "working");
  assert.deepEqual([...SIMPLE_CHOICES], ["wicked", "home", "import", "free"]);
});

test("simple connect: plain EN/ES words + plain errors with retry", () => {
  for (const k of ["title", "home", "import", "free", "retry", "routerNote"])
    assert.ok(ts("es", k).length > 3 && ts("es", k) !== ts("en", k), k);
  assert.match(plainError("ADMIN_CANCELLED", "en"), /admin/i);
  assert.match(plainError("HANDSHAKE_TIMEOUT", "en"), /did not answer/i);
  assert.match(plainError("INVALID_CONFIG", "es"), /válido/i);
});

test("simple connect wiring: button, sheet, IPC, vault, bundled scripts", () => {
  const app = read("src/app/App.tsx");
  assert.ok(app.includes("SimpleConnectPanel") && app.includes("simpleConnectAction"));
  assert.ok(app.includes('localStorage.getItem("wicked.advanced")==="1"'), "simple default for new users");
  assert.ok(app.includes('page==="Advanced"&&advanced&&'), "advanced panels buried in Advanced page");
  const panel = read("src/app/SimpleConnectPanel.tsx");
  // v0.8.7: main flow is Wicked-server-only; extras live in Advanced.
  assert.ok(panel.includes("provisionConnect"), "automatic Wicked server");
  for (const f of ["homeSetup", "torStart", "warpConnect", "importFile"])
    assert.ok(!panel.includes(f), f + " out of main flow");
  const free = read("src/app/FreeConnectPanel.tsx");
  assert.ok(app.includes("<FreeConnectPanel") && app.indexOf("<FreeConnectPanel") > app.indexOf('page==="Advanced"'),
    "extra connections buried in Advanced");
  const main = read("electron/main.cjs");
  assert.ok(main.includes("wicked:home-setup") && main.includes("-Verb RunAs"), "UAC, never silent");
  assert.ok(main.includes("CONSENT_REQUIRED"));
  const svc = read("service/Wicked.Core/Ipc/WickedPipeServer.cs");
  for (const c of ["simple-status", "simple-save", "simple-connect", "simple-forget", "home-peer-connect", "vpnhood-provision-file"])
    assert.ok(svc.includes(`case "${c}"`), c);
  const vault = read("service/Wicked.Core/Engine/SimpleTunnelVault.cs");
  assert.ok(vault.includes("ProtectedData.Protect") && vault.includes("BuiltinAdministratorsSid"));
  const pkg = JSON.parse(read("package.json"));
  assert.equal(pkg.version, "0.8.10");
  const res = JSON.stringify(pkg.build.extraResources);
  assert.ok(res.includes("Setup-WickedHomeServer.ps1") && res.includes("Setup-VpnHoodServer.ps1"),
    "home scripts bundled in installer");
  assert.ok(read("server/home-windows/Setup-WickedHomeServer.ps1").includes("wicked-home-peer-lan.conf"));
  assert.ok(read("server/vpnhood/Setup-VpnHoodServer.ps1").includes("vpnhood-access-key.txt"));
});

test("v0.6.1 audit fixes: consent, allowlist, disconnect, UAC, save, IP, stale, vault", () => {
  const app = read("src/app/App.tsx");
  assert.ok(!app.includes("simpleConnect(true)"), "no hard-coded consent");
  assert.ok(app.includes("autoConsent") && app.includes("simpleDisconnect"));
  assert.ok(app.includes('setSavedKind("none")'), "stale kind cleared");
  const svc = read("service/Wicked.Core/Ipc/WickedPipeServer.cs");
  assert.ok(svc.includes('detail is "ready" or "connected"'), "success allowlist");
  assert.ok(svc.includes('case "simple-disconnect"'));
  assert.ok(svc.includes("64 * 1024"), "frame fits OpenVPN configs");
  const vault = read("service/Wicked.Core/Engine/SimpleTunnelVault.cs");
  assert.ok(vault.includes("ProxyKinds") && vault.includes("GetByteCount"));
  assert.ok(vault.includes("corrupt vault"), "Load never throws");
  const main = read("electron/main.cjs");
  assert.ok(main.includes("taskkill.exe"), "timeout kills elevated tree");
  assert.ok(main.includes("60000"), "save size by encoded bytes");
  const panel = read("src/app/SimpleConnectPanel.tsx");
  assert.ok(panel.includes("AbortSignal.timeout(4000)"), "IP lookup timeout");
  assert.ok(panel.includes("SERVICE_UNAVAILABLE"), "bridge failure shown plainly");
  assert.ok(panel.includes("setFailed(true)"), "retry offered on failure");
  assert.equal(JSON.parse(read("package.json")).version, "0.8.10");
});

test("v0.6.1 CONNECT button clickable: glow overlay cannot swallow clicks", () => {
  const css = read("src/styles/global.css");
  // Root cause of John's dead CONNECT: .connect:before glow (340x240 at
  // top:90px) painted over the static button and ate every click.
  assert.ok(/\.connect:before\{[^}]*pointer-events:none/.test(css), "glow click-through");
  assert.ok(/\.connectbtn\{[^}]*position:relative[^}]*z-index:2/.test(css), "button above glow");
  const app = read("src/app/App.tsx");
  assert.ok(app.includes("setShowFree(true)"), "choose always opens sheet, never toggles shut");
  assert.ok(!app.includes("setShowFree(v=>!v)"), "no toggle-close on CONNECT");
  assert.ok(app.includes("simple-connect-panel"), "sheet scrolled into view");
  assert.ok(read("src/app/SimpleConnectPanel.tsx").includes('id="simple-connect-panel"'));
});

test("v0.6.1 map zooms to exit pin on connect, out on disconnect", () => {
  const map = read("src/app/IpMapPanel.tsx");
  assert.ok(map.includes("animateZoom(connected ? 3 : 1)"), "auto zoom in/out");
  assert.ok(map.includes("simpleActive"), "simple connect counts as connected");
  assert.ok(map.includes('addEventListener("wicked-ip"'), "map refreshes after IP check");
  assert.ok(map.includes("paintOrder"), "readable pin label halo");
  assert.ok(read("src/app/SimpleConnectPanel.tsx").includes('CustomEvent("wicked-ip")'));
  assert.ok(read("src/app/App.tsx").includes("simpleActive={simpleActive}"));
});
