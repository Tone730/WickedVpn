import test from "node:test"; import assert from "node:assert";
import { readFileSync } from "node:fs";
import { createStore, serverLoad, parseProcNetDev } from "../../server/backend/core.mjs";
const lib = readFileSync("src/lib/speeds.ts", "utf8");
const panel = readFileSync("src/app/SpeedPanel.tsx", "utf8");
const app = readFileSync("src/app/App.tsx", "utf8");
const backend = readFileSync("server/backend/index.mjs", "utf8");
const css = readFileSync("src/styles/global.css", "utf8");

test("live rates from counters, reset-safe", () => {
  assert.match(lib, /export function liveRates/);
  assert.match(lib, /b >= a \?/); // counter reset -> 0, never negative
  assert.match(panel, /liveRates\(prev\.current, cur\)/);
});
test("ping/jitter + gaming verdict", () => {
  assert.match(lib, /export function pingStats/);
  assert.match(lib, /jitter/);
  assert.match(lib, /Excellent for gaming/);
  assert.match(panel, /\/ping/);
});
test("handshake age + stale warning", () => {
  assert.match(lib, /handshakeAge/);
  assert.match(lib, /180_000/);
  assert.match(panel, /stale, tunnel may be dead/);
});
test("full test down+up+ping, history capped local", () => {
  assert.match(panel, /speedtest\?bytes=10000000/);
  assert.match(panel, /speedtest\/upload/);
  assert.match(lib, /slice\(0, 10\)/);
  assert.match(panel, /wicked\.speedHistory/);
  assert.match(panel, /clearHistory/);
});
test("backend ping/load/upload capped", () => {
  assert.match(backend, /"\/ping"/);
  assert.match(backend, /"\/server\/load"/);
  assert.match(backend, /"\/speedtest\/upload"/);
  assert.match(backend, /5_000_000/);
});
test("serverLoad real math", () => {
  const r = serverLoad(createStore(), { load1: 1, cpus: 2, memTotal: 100, memFree: 25, uptimeSec: 3600 });
  assert.equal(r.loadPct, 50); assert.equal(r.memPct, 75); assert.equal(r.peers, 0);
  assert.equal(serverLoad(createStore(), { load1: 99, cpus: 1 }).loadPct, 100);
});
test("parseProcNetDev sums non-loopback", () => {
  const txt = "Inter-| Receive\n face |bytes\n lo: 100 0 0 0 0 0 0 0 200 0\n ens6: 1000 0 0 0 0 0 0 0 2000 0\n";
  assert.deepEqual(parseProcNetDev(txt), { netRxBytes: 1000, netTxBytes: 2000 });
  assert.deepEqual(parseProcNetDev(""), { netRxBytes: null, netTxBytes: null });
});
test("panel on Overview, glass click-through, EN/ES", () => {
  assert.match(app, /<SpeedPanel lang=\{lang\} connected=\{connected\} traffic=\{traffic\}\/>/);
  assert.match(css, /\.speed-panel:before\{[^}]*pointer-events:none!important/);
  assert.match(css, /backdrop-filter:blur\(18px\)/);
  assert.match(panel, /Velocidad de red/);
});
test("version 0.8.7", () => {
  assert.match(readFileSync("package.json", "utf8"), /"version": "0\.8\.10"/);
  assert.match(readFileSync("src/lib/round2.ts", "utf8"), /APP_VERSION = "0\.8\.10"/);
});
