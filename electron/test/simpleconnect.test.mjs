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
  assert.deepEqual([...SIMPLE_CHOICES], ["home", "import", "free"]);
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
  assert.ok(app.includes('page==="Settings"&&advanced&&'), "advanced panels hidden in simple mode");
  const panel = read("src/app/SimpleConnectPanel.tsx");
  for (const f of ["homeSetup", "homePeerConnect", "vpnhoodProvisionFile", "simpleSave", "torStart", "warpConnect"])
    assert.ok(panel.includes(f), f);
  const main = read("electron/main.cjs");
  assert.ok(main.includes("wicked:home-setup") && main.includes("-Verb RunAs"), "UAC, never silent");
  assert.ok(main.includes("CONSENT_REQUIRED"));
  const svc = read("service/Wicked.Core/Ipc/WickedPipeServer.cs");
  for (const c of ["simple-status", "simple-save", "simple-connect", "simple-forget", "home-peer-connect", "vpnhood-provision-file"])
    assert.ok(svc.includes(`case "${c}"`), c);
  const vault = read("service/Wicked.Core/Engine/SimpleTunnelVault.cs");
  assert.ok(vault.includes("ProtectedData.Protect") && vault.includes("BuiltinAdministratorsSid"));
  const pkg = JSON.parse(read("package.json"));
  assert.equal(pkg.version, "0.5.9");
  const res = JSON.stringify(pkg.build.extraResources);
  assert.ok(res.includes("Setup-WickedHomeServer.ps1") && res.includes("Setup-VpnHoodServer.ps1"),
    "home scripts bundled in installer");
  assert.ok(read("server/home-windows/Setup-WickedHomeServer.ps1").includes("wicked-home-peer-lan.conf"));
  assert.ok(read("server/vpnhood/Setup-VpnHoodServer.ps1").includes("vpnhood-access-key.txt"));
});
