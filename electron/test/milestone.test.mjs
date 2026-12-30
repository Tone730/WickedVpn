import test from "node:test"; import assert from "node:assert";
import { readFileSync } from "node:fs";
import { selfTest, exportSettings, importSettings, RELEASE_LEDGER, STILL_NEEDED } from "../../src/lib/milestone.ts";
test("self-test never fake-green",()=>{
 assert.equal(selfTest({}).passed,0);
 assert.equal(selfTest({rendered:true}).verdict,"NOT PROVEN YET");
 const all=selfTest({rendered:1,serviceUp:1,handshake:1,ipMoved:1,dnsInside:1,killSwitchProven:1,backendUp:1,realServer:1});
 assert.equal(all.verdict,"FULLY PROVEN");});
test("backup strips secrets, import validates",()=>{
 const b=exportSettings({theme:"Dark",accountNumber:"1234567890123456",apiToken:"x",note:"1234567890123456"});
 const s=JSON.stringify(b); assert.ok(!s.includes("1234567890123456")); assert.equal(b.settings.theme,"Dark");
 assert.equal(importSettings({app:"other"}).ok,false);
 assert.equal(importSettings(b).ok,true);});
test("ledger, still-needed, wiring, version",()=>{
 assert.equal(RELEASE_LEDGER[0].v,"0.8.10"); assert.ok(STILL_NEEDED.length>=5);
 assert.ok(readFileSync("src/app/App.tsx","utf8").includes("<MilestonePanel"));
 assert.equal(JSON.parse(readFileSync("package.json","utf8")).version,"0.8.10");});
