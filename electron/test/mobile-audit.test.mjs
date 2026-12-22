import test from "node:test"; import assert from "node:assert";
import { readFileSync } from "node:fs";
import { mobileVerdict, auditScore, signingPlan, perfBudget, adaptivePollMs, cspCheck, sbomText, shouldAutoLock } from "../../src/lib/mobile-audit.ts";
test("mobile: PWA never tunnels, native gates honest",()=>{
 assert.equal(mobileVerdict("pwa").tunnels,false);
 assert.equal(mobileVerdict("android").tunnels,true);
 assert.equal(mobileVerdict("nope").ok,false);});
test("audit: no evidence no score, external audit required for claim",()=>{
 assert.equal(auditScore({}).score,0);
 assert.ok(auditScore({noDataCode:true,testsPass:true}).verdict.includes("Not audit-ready"));
 assert.ok(auditScore({externalAudit:true}).verdict.includes("Audited"));});
test("signing + perf + poll",()=>{
 assert.ok(signingPlan("windows").options[0].includes("Azure"));
 assert.equal(perfBudget({}).verdict.includes("Unmeasured"),true);
 assert.equal(perfBudget({bundleKb:9999}).rows[0].pass,false);
 assert.equal(adaptivePollMs("connected",false),30000);
 assert.equal(adaptivePollMs("connecting",true),1000);});
test("protection: csp, autolock, sbom, wiring",()=>{
 assert.equal(cspCheck("default-src 'self'; object-src 'none'; base-uri 'self'").ok,true);
 assert.equal(cspCheck("default-src * unsafe-inline").ok,false);
 assert.equal(shouldAutoLock(false,999),false); assert.equal(shouldAutoLock(true,20),true);
 assert.ok(sbomText().includes("tor expert bundle"));
 assert.ok(readFileSync("site/mobile/manifest.webmanifest","utf8").includes("shortcuts"));
 assert.ok(readFileSync("site/mobile/sw.js","utf8").includes("v3"));
 assert.ok(readFileSync("src/app/App.tsx","utf8").includes("MobileAuditPanel"));});
