import test from "node:test"; import assert from "node:assert";
import { readFileSync } from "node:fs";
import { sessionGuard, guardIntervalSec, PROFILES, validateProfile, updateDecision, redactConfig } from "../../src/lib/session.ts";
test("guard: leak disconnects/blocks, stale reconnects, unknown never protected",()=>{
 assert.equal(sessionGuard({connected:true,exitIp:"1.2.3.4",realIp:"1.2.3.4"}).action,"disconnect");
 assert.equal(sessionGuard({connected:true,exitIp:"1.2.3.4",realIp:"1.2.3.4",killSwitchActive:true}).action,"block");
 assert.equal(sessionGuard({connected:true,exitIp:"9.9.9.9",realIp:"1.2.3.4",handshakeAgeSec:999}).state,"stale");
 assert.equal(sessionGuard({connected:true}).state,"unknown");
 assert.equal(sessionGuard({connected:true,exitIp:"9.9.9.9",realIp:"1.2.3.4",handshakeAgeSec:10,dnsInside:true}).state,"protected");
 assert.equal(sessionGuard({connected:true,exitIp:"9.9.9.9",realIp:"1.2.3.4",handshakeAgeSec:10,dnsInside:false}).state,"dns-leak");
 assert.equal(guardIntervalSec("leaking"),5);});
test("profiles valid, secrets refused",()=>{
 for(const p of PROFILES) assert.equal(validateProfile(p).ok,true,p.id);
 assert.equal(validateProfile({id:"x",mtu:9999,keepalive:25,dns:"inside"}).ok,false);
 assert.equal(validateProfile({id:"ok-id",mtu:1400,keepalive:25,dns:"outside"}).ok,false);
 assert.equal(validateProfile({id:"ok-id",mtu:1400,keepalive:25,dns:"inside",password:"x"}).ok,false);});
test("updates: no downgrade, offer never auto-install, bad version unknown",()=>{
 assert.equal(updateDecision("0.4.8","0.4.7").action,"refuse-downgrade");
 assert.equal(updateDecision("0.4.8","0.4.8").action,"up-to-date");
 assert.ok(updateDecision("0.4.8","0.5.0").note.includes("Never auto-installs"));
 assert.equal(updateDecision("x","0.5.0").action,"unknown");});
test("redaction + wiring",()=>{
 const r=redactConfig("PrivateKey = abc123\naccount 1234567890123456\nss://xyz");
 assert.ok(!r.includes("abc123")&&!r.includes("1234567890123456")&&!r.includes("xyz"));
 assert.ok(readFileSync("src/app/App.tsx","utf8").includes("<SessionPanel"));
 assert.equal(JSON.parse(readFileSync("package.json","utf8")).version,"0.8.10");});
