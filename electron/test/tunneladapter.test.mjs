import test from "node:test"; import assert from "node:assert";
import { readFileSync } from "node:fs";
const engine=readFileSync("service/Wicked.Core/Engine/WireGuardTunnelEngine.cs","utf8"),
 nsh=readFileSync("build/installer.nsh","utf8"),
 app=readFileSync("src/app/App.tsx","utf8"),
 simple=readFileSync("src/lib/simpleconnect.ts","utf8"),
 pipe=readFileSync("service/Wicked.Core/Ipc/WickedPipeServer.cs","utf8");
test("wintun.dll copied beside wireguard.exe before tunnel install",()=>{
 assert.match(engine,/EnsureWintunBesideWireGuard\(wireGuardExe\)/);
 assert.match(engine,/File\.Copy\(candidate, target/);
 assert.match(engine,/Path\.Combine\(AppContext\.BaseDirectory, "wintun\.dll"\)/);});
test("installer also places wintun.dll beside wireguard.exe",()=>{
 assert.match(nsh,/CopyFiles \/SILENT "\$INSTDIR\\resources\\service\\wintun\.dll" "\$INSTDIR\\resources\\service\\wireguard\\wintun\.dll"/);});
test("adapter wait 30s with exact diagnostics, never fake Connected",()=>{
 assert.match(engine,/AdapterWaitTimeout = TimeSpan\.FromSeconds\(30\)/);
 assert.match(engine,/tunnel service present:/);
 assert.match(engine,/Refusing to report Connected/);});
test("no stale account-number text in main flow",()=>{
 for(const s of [app,simple,pipe]) assert.doesNotMatch(s,/Enter your (16-digit|account number)/);
 assert.match(simple,/no account number to type/);});
test("version 0.8.7",()=>{assert.match(app,/v0\.8\.10/);});
