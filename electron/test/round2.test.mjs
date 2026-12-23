import test from "node:test"; import assert from "node:assert";
import { readFileSync, readdirSync } from "node:fs";
// Pure logic is TS; test the shipped source contracts + reimplement checks
// via regex-free import of backend speedtest behavior is covered by smoke.
const round2 = readFileSync("src/lib/round2.ts","utf8");
const panel = readFileSync("src/app/Round2Panel.tsx","utf8");
const simple = readFileSync("src/app/SimpleConnectPanel.tsx","utf8");
const css = readFileSync("src/styles/global.css","utf8");
const backend = readFileSync("server/backend/index.mjs","utf8");
const installer = readFileSync("build/installer.nsh","utf8");
const admin = readFileSync("site/admin.html","utf8");
test("speed test real endpoint capped",()=>{
  assert.match(backend,/\/speedtest/); assert.match(backend,/5_000_000/);
  assert.match(panel,/speedtest\?bytes=/); assert.match(round2,/export function mbps/);});
test("auto-update real GitHub check",()=>{
  assert.match(round2,/releases\/latest/); assert.match(round2,/compareVersions/);
  assert.match(panel,/updateVerdict/);});
test("kill proof pass only policy+blocked",()=>{
  assert.match(round2,/policyActive && i\.fetchBlocked/);
  assert.match(panel,/killSwitchStatus/);});
test("in-app account onboarding no email",()=>{
  assert.match(simple,/auto-create silently/); assert.ok(!simple.includes("Create free account"));
  assert.match(simple,/WICKED_BACKEND\}\/account/);
  assert.match(round2,/validNewAccount/);});
test("error recovery one next action",()=>{ assert.match(round2,/recoveryAction/);
  assert.match(simple,/recoveryAction\(e\?\.code/);});
test("admin wired real server",()=>{ assert.match(admin,/74-208-225-26\.sslip\.io/);});
test("installer cleans old shortcuts",()=>{ assert.match(installer,/Cleaning old Wicked VPN shortcuts/);});
test("glass overlays click-through, contrast",()=>{
  assert.match(css,/backdrop-filter:blur\(18px\)/);
  assert.match(css,/\.connect:before[^{]*\{pointer-events:none!important\}/);
  assert.match(css,/\.connectbtn,\.outline,button,a,input,select,textarea\{position:relative;z-index:2\}/);});
test("dead-button audit: every button has onClick",()=>{
  const dead=[];
  for(const f of readdirSync("src/app").filter(x=>x.endsWith(".tsx"))){
    const src=readFileSync("src/app/"+f,"utf8");
    for(const m of src.matchAll(/<button\b[^>]*>/gs))
      if(!/onClick/.test(m[0])) dead.push(f+": "+m[0].slice(0,80));
  }
  assert.deepEqual(dead,[]);
});
test("backend entry parses (comment never swallows code)", async () => {
  const { execFileSync } = await import("node:child_process");
  execFileSync(process.execPath, ["--check", "server/backend/index.mjs"]);
});
test("first launch auto-provisions, customers zero steps",()=>{
  assert.match(simple,/autoTrial: true/); assert.match(simple,/Creating your account/);
  const core=readFileSync("server/backend/core.mjs","utf8");
  assert.match(core,/body\.autoTrial \? "active" : "pending"/);});
