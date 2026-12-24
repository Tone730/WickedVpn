import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = p => readFileSync(new URL("../../" + p, import.meta.url), "utf8");

// v0.8.3 CONNECT WORKED on John's PC, then disconnect failed him: the
// sheet button always said "Connect automatically" and re-provisioned
// over the live tunnel ("it just keeps connecting"), the real DISCONNECT
// button hid while the sheet was open, and the IP check captured the
// exit IP as "before", overwrote his real IP, and showed a false red
// home-server error while Connected+Protected.
test("sheet button is DISCONNECT while connected, never re-provisions", () => {
  const panel = read("src/app/SimpleConnectPanel.tsx");
  assert.match(panel, /connected \? ts\(lang, "disconnectBtn"\) : ts\(lang, "wickedBtn"\)/);
  assert.match(panel, /if \(connected\) \{ await disconnect\(\); return; \}/);
  assert.match(panel, /d\(\)\?\.disconnect\?\.\(\) \?\? d\(\)\?\.simpleDisconnect\?\.\(\)/);
  assert.match(panel, /connected \? "connectbtn disconnectbtn" : "connectbtn"/);
  const simple = read("src/lib/simpleconnect.ts");
  assert.match(simple, /disconnectBtn: "DISCONNECT"/);
  assert.match(simple, /disconnectBtn: "DESCONECTAR"/);
});

test("main DISCONNECT stays visible with sheet open; manual stop blocks auto-reconnect", () => {
  const app = read("src/app/App.tsx");
  assert.doesNotMatch(app, /\{!showFree&&<button className="connectbtn"/);
  assert.match(app, /className=\{connected\?"connectbtn disconnectbtn":"connectbtn"\}/);
  assert.match(app, /autoConnectTried\.current=true;reconnectTried\.current=true;/);
  assert.match(app, /connected=\{connected\}/);
  assert.match(app, /onDisconnected=\{\(\)=>\{autoConnectTried\.current=true/);
  assert.match(read("src/styles/global.css"), /\.connectbtn\.disconnectbtn\{color:#fff;background:linear-gradient\(120deg,#e5484d/);
});

test("IP proof: before-IP only valid while disconnected, exit never labeled real, no false red", () => {
  const panel = read("src/app/SimpleConnectPanel.tsx");
  assert.match(panel, /const validBefore = before && before\.ip !== after\.ip \? before/);
  assert.match(panel, /if \(validBefore\) localStorage\.setItem\("wicked\.ipBefore"/);
  assert.doesNotMatch(panel, /if \(before\) localStorage\.setItem\("wicked\.ipBefore"/);
  assert.match(panel, /border: `1px solid \$\{failed \? "#e5484d" : "#3fb950"\}`/);
  const simple = read("src/lib/simpleconnect.ts");
  assert.doesNotMatch(simple, /Home server on this same PC keeps your home IP/);
  const map = read("src/app/IpMapPanel.tsx");
  assert.match(map, /const realBefore = connected && before && after && before\.ip === after\.ip \? null : before;/);
  assert.match(map, /ipHideVerdict\(realBefore, after, connected\)/);
});

test("version 0.8.5, ledger head records CONNECT WORKED + disconnect fix", () => {
  assert.equal(JSON.parse(read("package.json")).version, "0.8.5");
  assert.match(read("src/lib/milestone.ts"), /RELEASE_LEDGER=\[\{v:"0\.8\.5",what:"CONNECT WORKED on John PC/);
});

test("speed honesty: HTTPS response median, warmup discarded, bigger test, peer records labeled", () => {
  const panel = read("src/app/SpeedPanel.tsx");
  assert.match(panel, /Server response \(HTTPS\)/);
  assert.match(panel, /not ICMP\/game ping/);
  assert.match(panel, /if \(i > 0\) samples\.push/);
  assert.match(panel, /speedtest\?bytes=10000000/);
  assert.match(panel, /peer records \(not live users\)/);
  assert.match(read("src/lib/speeds.ts"), /median/);
  assert.match(read("server/backend/index.mjs"), /Math\.min\(25_000_000,/);
});
