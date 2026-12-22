import test from "node:test"; import assert from "node:assert";
import { BACKUP_ROUTES, DEFAULT_FALLBACK, backupChainTemplate, decideFallback,
  dohFallbackOrder, rankBackups, rankWanLinks, scoreConnection } from "../../src/lib/backup.ts";
const good={latencyMs:25,jitterMs:2,lossPct:0,handshakeAgeSec:30,throughputMbps:120,loadPct:20};
const bad={latencyMs:400,jitterMs:60,lossPct:8,handshakeAgeSec:600,throughputMbps:2,loadPct:97};
test("quality scoring: good excellent, bad poor, empty unknown not faked",()=>{
  assert.equal(scoreConnection(good).grade,"excellent");
  assert.equal(scoreConnection(bad).grade,"poor");
  const u=scoreConnection({latencyMs:null,jitterMs:null,lossPct:null,handshakeAgeSec:null,throughputMbps:null,loadPct:null});
  assert.equal(u.grade,"unknown"); assert.equal(u.score,0);
});
test("fallback: auto-switch OFF by default never switches",()=>{
  assert.equal(DEFAULT_FALLBACK.autoSwitch,false);
  const chain=backupChainTemplate(); chain[0].quality=bad; chain[1].quality=good;
  const d=decideFallback("wicked-own",chain,DEFAULT_FALLBACK,0,null);
  assert.equal(d.action,"none"); assert.match(d.reason,/OFF/);
});
test("fallback: ON switches to healthy backup, anti-flap + cooldown hold",()=>{
  const chain=backupChainTemplate(); chain[0].quality=bad; chain[1].quality=good;
  const on={...DEFAULT_FALLBACK,autoSwitch:true};
  const d=decideFallback("wicked-own",chain,on,0,null);
  assert.equal(d.action,"switch"); assert.equal(d.toId,"proton-free");
  assert.equal(decideFallback("wicked-own",chain,on,6,null).action,"none");
  assert.equal(decideFallback("wicked-own",chain,on,0,Date.now()).action,"none");
});
test("fallback: healthy current stays; no healthy backup = no fake switch",()=>{
  const chain=backupChainTemplate(); chain[0].quality=good;
  assert.equal(decideFallback("wicked-own",chain,{...DEFAULT_FALLBACK,autoSwitch:true},0,null).action,"stay");
  chain[0].quality=bad; // backups unmeasured = unknown score 0
  const d=decideFallback("wicked-own",chain,{...DEFAULT_FALLBACK,autoSwitch:true},0,null);
  assert.equal(d.action,"none"); assert.match(d.reason,/no healthy backup/);
});
test("rank: cooling-down failure sinks below healthy",()=>{
  const chain=backupChainTemplate(); chain[0].quality=good; chain[0].lastFailureAt=Date.now(); chain[0].failures=2;
  chain[1].quality=good;
  const r=rankBackups(chain); assert.equal(r[0].id,"proton-free"); assert.equal(r.at(-1).coolingDown,true);
});
test("backup routes: third-party never sellable, honest limits, https",()=>{
  assert.ok(BACKUP_ROUTES.length>=12);
  for(const r of BACKUP_ROUTES){ assert.ok(r.limits.length>20,r.id); assert.match(r.url,/^https:\/\//); }
  for(const id of ["riseup","calyx","hide-me-free","privado-free","tunnelbear-free","zerotier"])
    assert.equal(BACKUP_ROUTES.find(r=>r.id===id).sellable,false,id);
  assert.match(BACKUP_ROUTES.find(r=>r.id==="privado-free").limits,/Premium-only/);
  assert.match(BACKUP_ROUTES.find(r=>r.id==="wg-easy").limits,/AGPL/);
});
test("multi-WAN: wired fast first, metered/down last",()=>{
  const r=rankWanLinks([
    {id:"hot",name:"Hotspot",kind:"hotspot",up:true,latencyMs:60,downMbps:30,metered:true},
    {id:"eth",name:"Ethernet",kind:"ethernet",up:true,latencyMs:8,downMbps:500,metered:false},
    {id:"down",name:"Down",kind:"wifi",up:false,latencyMs:null,downMbps:null,metered:false}]);
  assert.equal(r[0].id,"eth"); assert.equal(r.at(-1).id,"down");
});
test("DoH fallback order: primary first, all https",()=>{
  const o=dohFallbackOrder("mullvad"); assert.equal(o[0].id,"mullvad"); assert.equal(o.length,4);
  for(const d of o) assert.match(d.url,/^https:\/\//);
  assert.equal(dohFallbackOrder("nope").length,4);
});
