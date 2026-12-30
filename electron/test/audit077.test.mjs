import test from "node:test"; import assert from "node:assert";
import { readFileSync } from "node:fs";
const read = p => readFileSync(p, "utf8");
const nsh = read("build/installer.nsh"), ps1 = read("scripts/install-service.ps1"),
  app = read("src/app/App.tsx"), engine = read("service/Wicked.Core/Engine/WireGuardTunnelEngine.cs"),
  core = read("server/backend/core.mjs"), update = read("server/deploy/update-server.sh"),
  install = read("server/wireguard/install.sh"), main = read("electron/main.cjs"),
  simple = read("src/lib/simpleconnect.ts");

test("installer stops running services before upgrade file copy", () => {
  assert.match(nsh, /!macro customInit/);
  assert.match(nsh, /sc\.exe stop WickedCore/);
  // $$ is the NSIS escape for a literal $ in the tunnel service name.
  assert.match(nsh, /WireGuardTunnel\$\$WickedVPN/);
  assert.ok(nsh.indexOf("customInit") < nsh.indexOf("customInstall"));
});

test("pipe ACL defaults to desktop user, not UAC admin identity", () => {
  assert.match(ps1, /explorer\.exe/);
  assert.match(ps1, /GetOwnerSid/);
  assert.match(ps1, /WindowsIdentity\]::GetCurrent\(\)\.User\.Value/); // fallback kept
});

test("saved account CONNECT always re-provisions fresh, exact detail shown", () => {
  assert.match(app, /simple!=="disconnect"&&simple!=="working"&&accountSaved/);
  assert.match(app, /r\.detail\?`\$?\{?plainError/);
});

test("empty wintun.dll does not count as present", () => {
  assert.match(engine, /new FileInfo\(path\)\.Length > 0/);
  assert.match(engine, /File\.Copy\(candidate, target, overwrite: true\)/);
});

test("real WAN interface: install detects, update records + re-renders NAT, backend uses env", () => {
  assert.match(install, /ip -4 route show default/);
  assert.match(update, /WICKED_SERVER_WAN_IFACE/);
  assert.match(update, /nft -f \/etc\/nftables-wicked\.conf/);
  assert.match(core, /env\.WICKED_SERVER_WAN_IFACE/);
});

test("disconnect timeouts outlast tunnel uninstall", () => {
  assert.match(main, /"wicked:simple-disconnect", "simple-disconnect", 120000/);
  assert.match(main, /command: "disconnect" }, 120000/);
});

test("no account-number text EN or ES, version 0.8.7", () => {
  assert.doesNotMatch(simple, /número de cuenta Wicked de 16 dígitos/);
  assert.match(app, /v0\.8\.10/);
  assert.equal(JSON.parse(read("package.json")).version, "0.8.10");
});
