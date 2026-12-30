import test from "node:test"; import assert from "node:assert";
import { readFileSync } from "node:fs";
const read = p => readFileSync(p, "utf8");
const engine = read("service/Wicked.Core/Engine/WireGuardTunnelEngine.cs"),
  wfp = read("service/Wicked.Core/Engine/WfpKillSwitch.cs"),
  nsh = read("build/installer.nsh"),
  pkg = JSON.parse(read("package.json"));

test("v0.8.7 root cause: config file is NOT deleted right after installtunnelservice", () => {
  // The tunnel service reads the .conf from disk at start; deleting it
  // immediately raced startup -> service present, adapter never appears.
  const install = engine.indexOf('"/installtunnelservice", configPath');
  assert.ok(install > 0);
  const after = engine.slice(install, install + 1600);
  assert.doesNotMatch(after, /DeleteConfigFile\(configPath\)/);
  assert.match(engine, /reads it from disk at every start/);
  // Home server path had the same bug.
  assert.doesNotMatch(engine, /finally \{ try \{ DeleteConfigFile\(configPath\)/);
  // Config is deleted on disconnect/stop, after uninstall.
  assert.match(engine, /Config only deleted after the service is gone/);
});

test("tunnel service state is queried and explicitly started, not just present", () => {
  assert.match(engine, /QueryServiceStatusEx/);
  assert.match(engine, /StartServiceW/);
  assert.match(engine, /EnsureTunnelServiceRunningAsync/);
  assert.match(engine, /win32 exit:/);
  assert.match(engine, /service exit:/);
});

test("adapter detection is not alias-only: wg interfaces + NIC names + GUID LUID", () => {
  assert.match(engine, /"show", "interfaces"/);
  assert.match(engine, /NetworkInterface\.GetAllNetworkInterfaces/);
  assert.match(engine, /TryGetInterfaceLuidByGuid/);
  assert.match(wfp, /ConvertInterfaceGuidToLuid/);
  assert.match(engine, /matching adapters:/);
});

test("diagnostics include sanitized WireGuard log, never keys/account numbers", () => {
  assert.match(engine, /"\/dumplog"/);
  assert.match(engine, /SanitizeDiagnostic/);
  assert.match(engine, /\[A-Za-z0-9\+\/\]\{43\}=/);
  assert.match(engine, /config file present:/);
});

test("wintun.dll always refreshed beside wireguard.exe (engine + installer)", () => {
  assert.match(engine, /always refresh it from/);
  assert.doesNotMatch(nsh, /IfFileExists "\$INSTDIR\\resources\\service\\wireguard\\wintun\.dll" wickedWintunDone/);
  assert.match(nsh, /always overwrite/);
});

test("version 0.8.7 distinguishable", () => {
  assert.equal(pkg.version, "0.8.10");
  assert.match(read("src/app/App.tsx"), /v0\.8\.10/);
  assert.match(read("src/lib/milestone.ts"), /RELEASE_LEDGER=\[\{v:"0\.8\.10"/);
});
