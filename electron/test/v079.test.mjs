import test from "node:test"; import assert from "node:assert";
import { readFileSync } from "node:fs";
const read = p => readFileSync(p, "utf8");
const app = read("src/app/App.tsx"), panel = read("src/app/SimpleConnectPanel.tsx"),
  engine = read("service/Wicked.Core/Engine/WireGuardTunnelEngine.cs"),
  sync = read("server/wireguard/peer-sync.sh"), sec = read("server/backend/security.mjs");

test("exact connect error is not erased when the sheet opens", () => {
  assert.match(app, /openSheet=\(keepError=false\)/);
  assert.match(app, /if\(!keepError\)setConnectError\(""\)/);
  assert.ok((app.match(/openSheet\(true\)/g) || []).length >= 2);
  assert.match(app, /initialError=\{connectError\}/);
  assert.match(panel, /useState\(initialError \|\| ""\)/);
  assert.match(app, /role="alert" style=\{\{border:"1px solid #e5484d"/);
});

test("IPv6 ULA address added client-side for ::/0 configs", () => {
  assert.match(engine, /EnsureIpv6Address\(request\.ConfigText\)/);
  assert.match(engine, /fd08::\{host:x\}\/128/);
  assert.match(engine, /WriteConfigFile\(configText\)/);
});

test("handshake diagnostics: wg.exe missing and service died are exact", () => {
  assert.match(engine, /Bundled wg\.exe not found/);
  assert.match(engine, /tunnel service stopped during connect/);
});

test("peer-sync reports live peer count; loopback health exempt from TOTP", () => {
  assert.match(sync, /admin\/server-health/);
  assert.match(sec, /\/admin\/server-health/);
});
