import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = p => readFileSync(new URL("../../" + p, import.meta.url), "utf8");

// v0.8.7: more connection options that actually work, no conflict with
// the proven main CONNECT. All toggles OFF by default.
test("options default OFF and sanitize strict-true only", () => {
  const lib = read("src/lib/connection-options.ts");
  assert.match(lib, /tcpFallback: false, adBlockDns: false, allowLan: false, compatMtu: false/);
  assert.match(lib, /tcpFallback: r\.tcpFallback === true/);
  const panel = read("src/app/ConnectionOptionsPanel.tsx");
  assert.match(panel, /TCP 443 mode/);
  assert.match(panel, /Block ads/);
  assert.match(panel, /Allow local network/);
  assert.match(panel, /Network compatibility/);
  assert.match(panel, /All off by default/);
  assert.match(panel, /switch-control/);
  assert.match(panel, /setting-row/);
});

test("config rewrite: DNS/MTU/LAN/TCP endpoint, main path untouched when off", () => {
  const lib = read("src/lib/connection-options.ts");
  assert.match(lib, /94\.140\.14\.14/);
  assert.match(lib, /COMPAT_MTU = 1280/);
  assert.match(lib, /Endpoint = 127\.0\.0\.1:/);
  // LAN bypass excludes RFC1918: no 10/8, 172.16/12, 192.168/16 routes
  const lan = /LAN_BYPASS_ALLOWED_IPS =\s*\n?\s*"([^"]+)"/.exec(lib)[1];
  assert.ok(!lan.includes("10.0.0.0/8") && !lan.includes("192.168.0.0/16"));
  assert.ok(lan.includes("::/1") && lan.includes("8000::/1") && !lan.includes("::/0"),
    "IPv6 full-tunnel via split routes, never ::/0 (WFP block-untunneled)");
  const cs = read("service/Wicked.Core/Engine/ConnectionOptions.cs");
  assert.ok(cs.includes("94.140.14.14, 94.140.15.15"));
  assert.ok(cs.includes("CompatMtuValue = 1280"));
  assert.ok(cs.includes("TcpLocalPort = 51821"));
  assert.ok(cs.includes("udp://127.0.0.1:"));
  assert.ok(cs.includes("timeout_sec=0"));
});

test("plumbing: UI -> preload -> main allowlist -> service, disconnect stops relay", () => {
  assert.match(read("src/app/SimpleConnectPanel.tsx"), /loadConnectionOptions\(\)/);
  assert.match(read("src/app/App.tsx"), /loadConnectionOptions\(\)/);
  assert.match(read("src/app/App.tsx"), /<ConnectionOptionsPanel lang=\{lang\}\/>/);
  const main = read("electron/main.cjs");
  assert.match(main, /tcpFallback: options\?\.tcpFallback === true/);
  const pipe = read("service/Wicked.Core/Ipc/WickedPipeServer.cs");
  assert.match(pipe, /connOptions = new ConnectionOptions\(/);
  assert.match(pipe, /config = connOptions\.Apply\(config\);/);
  assert.ok((pipe.match(/_tcpFallback\.Stop\(\)/g) || []).length >= 3,
    "relay stopped on disconnect, simple-disconnect, and non-TCP connect");
  assert.match(pipe, /TCP 443 mode in Advanced \(needs the v0\.8\.7 server update\)/);
});

test("server deploy: pinned wstunnel, restricted to WireGuard, Caddy /wg-tcp", () => {
  const sh = read("server/deploy/update-server.sh");
  assert.match(sh, /WS_SHA=512edf4e7bb64fc133522220123514868fae75b5bae4124b53e396787276aa23/);
  assert.match(sh, /sha256sum -c -/);
  assert.match(sh, /--restrict-to 127\.0\.0\.1:/);
  assert.match(sh, /handle \/wg-tcp\/\*/);
  assert.match(sh, /wicked-wstunnel/);
  // Regression: wstunnel 11.1.0 SERVER rejects -P (client-only flag) and
  // crash-loops -> Caddy 502 on /wg-tcp. Server must use -r wg-tcp, and
  // the deploy must prove the relay answers (plain GET 400) or fail loud.
  assert.match(sh, /wstunnel server ws:\/\/127\.0\.0\.1:18080 .* -r wg-tcp/);
  assert.doesNotMatch(sh, /wstunnel server [^\n]* -P /);
  assert.match(sh, /127\.0\.0\.1:18080\/wg-tcp\//);
  assert.match(sh, /journalctl -u wicked-wstunnel/);
});
