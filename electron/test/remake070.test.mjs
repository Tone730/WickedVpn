import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = p => readFileSync(new URL("../../" + p, import.meta.url), "utf8");

test("v0.7.0 deep remake: simple shell, map first, no sample clutter", () => {
  const app = read("src/app/App.tsx");
  assert.ok(app.includes("v0.7.0") && app.includes("DEEP REMAKE"));
  // Map renders before the connect card on Overview (Mullvad-style).
  assert.ok(app.indexOf("<IpMapPanel") < app.indexOf('className="connect"'), "map first");
  // Simple mode: only real locations reach the map; samples are Advanced.
  assert.ok(app.includes("advanced?locations:realLocations"), "samples out of simple mode");
  assert.ok(app.includes('page==="Advanced"&&advanced&&'), "catalogs buried in Advanced");
  // No fake metrics / dead promo / dead user chevron in the remake.
  for (const dead of ["DOWNLOAD", "Wicked, without limits", "Local profile", "DEMO DATA"])
    assert.ok(!app.includes(dead), dead + " removed");
  // Every nav page reachable in simple mode except Advanced.
  assert.ok(app.includes('advanced||name!=="Advanced"'));
  const map = read("src/app/IpMapPanel.tsx");
  assert.ok(map.includes("simple?: boolean") && map.includes("!simple &&"), "map clutter hidden in simple");
  assert.ok(map.includes("setZoom(connected ? 3 : 1)"), "zoom in on connect, out on disconnect");
});

test("v0.7.0 CONNECT automatic: account remembered, no choices in main flow", () => {
  const app = read("src/app/App.tsx");
  assert.ok(app.includes('simple==="choose"&&accountSaved'), "remembered account connects directly");
  assert.ok(app.includes('provisionConnect("","",killOptIn)'), "no sheet when account saved");
  const panel = read("src/app/SimpleConnectPanel.tsx");
  assert.ok(panel.includes("provisionConnect(acct"));
  for (const extra of ["homeSetup", "torStart", "warpConnect", "validateImport"])
    assert.ok(!panel.includes(extra), extra + " is an Advanced extra, not main flow");
});

test("v0.7.0 kill switch opt-in wired through every WireGuard connect", () => {
  const app = read("src/app/App.tsx");
  assert.ok(app.includes("wicked.killSwitchOptIn") && app.includes("killSwitchRemove"));
  assert.ok(app.includes("simpleConnect(autoConsent,killOptIn)"));
  const preload = read("electron/preload.cjs");
  assert.ok(preload.includes("killSwitch === true"));
  const main = read("electron/main.cjs");
  assert.ok(main.includes("killSwitch: killSwitch === true"));
  const svc = read("service/Wicked.Core/Ipc/WickedPipeServer.cs");
  assert.ok(svc.includes('new WireGuardConnectRequest("simple-tunnel", conf, killOptIn)'));
  assert.ok(svc.includes('new WireGuardConnectRequest("wicked-server", config, killOptIn)'));
  // Honest: never claimed proven.
  assert.ok(app.includes("Not proven leak-proof yet") || app.includes("still needs the Windows proof"));
});

test("v0.7.0 settings: account, saved tunnel forget, advanced toggle", () => {
  const app = read("src/app/App.tsx");
  assert.ok(app.includes("simpleForget") && app.includes("accountStatus"));
  assert.equal(JSON.parse(read("package.json")).version, "0.7.0");
  assert.ok(read("server/backend/core.mjs").includes('version: "0.7.0"'));
});
