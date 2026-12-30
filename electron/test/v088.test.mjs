import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = p => readFileSync(new URL("../../" + p, import.meta.url), "utf8");

// v0.8.8: TCP 443 mode handshake timed out on John's PC (2026-12-29).
// Root cause: rewritten config kept AllowedIPs ::/0, which makes
// WireGuard for Windows enable block-untunneled-traffic WFP rules
// allowing only the Endpoint IP out. TCP mode endpoint is 127.0.0.1,
// so wstunnel's own TCP 443 to the server was blocked. Server side
// was proven live (wss upgrade 101, local wstunnel loop OK).
test("TCP config: no /0 AllowedIPs, split IPv6, server /32 excluded", () => {
  const lib = read("src/lib/connection-options.ts");
  assert.ok(!lib.includes('"::/0"') && !lib.includes(", ::/0\""),
    "no literal ::/0 in rewritten AllowedIPs");
  assert.match(lib, /"::\/1", "8000::\/1"/);
  const cs = read("service/Wicked.Core/Engine/ConnectionOptions.cs");
  assert.ok(!cs.includes(", ::/0"), "C# mirror: no literal ::/0");
  assert.match(cs, /::\/1, 8000::\/1/);
  assert.match(cs, /block-untunneled/);
});

test("relay: fail-loud startup, log tail surfaced, proxy env stripped", () => {
  const cs = read("service/Wicked.Core/Engine/ConnectionOptions.cs");
  assert.match(cs, /WaitForExit\(800\)/);
  assert.match(cs, /TCP mode engine exited at startup/);
  assert.match(cs, /Environment\.Remove\(k\)/);
  assert.match(cs, /--dns-resolver/);
  const pipe = read("service/Wicked.Core/Ipc/WickedPipeServer.cs");
  assert.match(pipe, /TCP 443 mode: tunnel handshake timed out through the relay\. Relay log: /);
  assert.match(pipe, /_tcpFallback\.LogTail/);
});

test("version 0.8.10", () => {
  assert.match(read("package.json"), /"version": "0\.8\.10"/);
  assert.match(read("src/app/App.tsx"), /BETA v0\.8\.10/);
});
