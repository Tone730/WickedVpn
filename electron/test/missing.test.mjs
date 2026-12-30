import test from "node:test"; import assert from "node:assert";
import { readFileSync } from "node:fs";
import { quickConnect, searchServers, quotaWarning, addHistory, trayActions, formatDuration, formatBytes } from "../../src/lib/missing.ts";
const locs=[{id:"s1",city:"Sample",sample:true,latencyMs:1},{id:"a",city:"Miami",country:"US",latencyMs:40,loadPct:80},
 {id:"b",city:"Dallas",country:"US",latencyMs:60,loadPct:10,favorite:true},{id:"c",city:"Down",down:true,latencyMs:5}];
test("quick connect never picks sample/down, favorite+load wins",()=>{
 assert.equal(quickConnect(locs).pick.id,"b");
 assert.equal(quickConnect([{id:"s",sample:true}]).pick,null);
 assert.ok(quickConnect([]).note.includes("never faked"));});
test("search/filter/sort",()=>{
 assert.deepEqual(searchServers(locs,"us").map(l=>l.id),["a","b"]);
 assert.equal(searchServers(locs,"",{onlyReal:true}).length,3);
 assert.equal(searchServers(locs,"miami")[0].id,"a");});
test("quota warnings",()=>{
 assert.equal(quotaWarning(0,null).level,"unlimited");
 assert.equal(quotaWarning(8e9,10e9).level,"warn");
 assert.equal(quotaWarning(10e9,10e9).level,"exceeded");});
test("history privacy + cap, tray, formats, wiring",()=>{
 const h=addHistory([],{locationId:"1.2.3.4",result:"connected",durationSec:60},1000);
 assert.equal(h[0].locationId,"redacted"); assert.ok(!JSON.stringify(h).includes("1.2.3.4"));
 let many=[]; for(let i=0;i<60;i++) many=addHistory(many,{locationId:"x"},i);
 assert.equal(many.length,50);
 assert.equal(trayActions(true)[0].id,"disconnect");
 assert.equal(formatDuration(3661),"1h 1m"); assert.equal(formatBytes(1536),"1.5 KB");
 assert.ok(readFileSync("src/app/App.tsx","utf8").includes("<MissingPanel"));
 assert.equal(JSON.parse(readFileSync("package.json","utf8")).version,"0.8.10");});
