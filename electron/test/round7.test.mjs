import test from "node:test"; import assert from "node:assert";
import { readFileSync } from "node:fs";
import { LAND_DOTS } from "../../src/lib/worldmap.ts";
const app = readFileSync("src/app/App.tsx","utf8");
const panel = readFileSync("src/app/IpMapPanel.tsx","utf8");
const pipe = readFileSync("service/Wicked.Core/Ipc/WickedPipeServer.cs","utf8");
const eng = readFileSync("service/Wicked.Core/Engine/WireGuardTunnelEngine.cs","utf8");
test("dotted landmass, no cartoon continents",()=>{
  assert.ok(LAND_DOTS.length>800 && LAND_DOTS.length<4000, LAND_DOTS.length);
  assert.ok(panel.includes("LAND_DOTS") && !panel.includes("#2e7d4f") && !panel.includes("#0b2a4a"));
  assert.ok(panel.includes("maxHeight: 290"));
});
test("CONNECT hero before map on Overview",()=>{
  const ov = app.slice(app.indexOf('page==="Overview"'));
  assert.ok(ov.indexOf('className="connect') < ov.indexOf("<IpMapPanel"), "connect first");
});
test("exact sanitized errors, never generic",()=>{
  assert.ok(pipe.includes("SafeDetail(ex)"));
  assert.ok(!pipe.includes("Provisioning failed. Nothing is connected"));
  assert.ok(pipe.includes("[redacted]"));
});
test("stale tunnel self-heal",()=>{
  assert.ok(eng.includes("self-heal") && eng.includes('"/uninstalltunnelservice", TunnelName'));
  assert.ok(!eng.includes("A WireGuard tunnel session already exists"));
});
test("primary button always visible, DISCONNECT while connected (v0.8.6)",()=>{
  // Hiding DISCONNECT while the sheet was open left John with only a
  // "Connect automatically" button that re-provisioned over the tunnel.
  assert.ok(!app.includes("{!showFree&&<button"));
  assert.ok(app.includes('className={connected?"connectbtn disconnectbtn":"connectbtn"}'));
});
test("no account input in main flow, auto-create silent",()=>{
  const panel = readFileSync("src/app/SimpleConnectPanel.tsx","utf8");
  assert.ok(!panel.includes("accountPh") && !panel.includes("Create free account"));
  assert.ok(panel.includes("auto-create silently"));
});
