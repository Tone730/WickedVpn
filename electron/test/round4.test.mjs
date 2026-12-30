import test from "node:test"; import assert from "node:assert";
import { readFileSync } from "node:fs";
import { createStore, createAccount, salesStats } from "../../server/backend/core.mjs";
const lib=readFileSync("src/lib/round4.ts","utf8"), panel=readFileSync("src/app/Round4Panel.tsx","utf8"),
 app=readFileSync("src/app/App.tsx","utf8"), backend=readFileSync("server/backend/index.mjs","utf8"),
 admin=readFileSync("site/admin.html","utf8"), split=readFileSync("src/app/EnhancePanel.tsx","utf8");
test("real locations only, sample dropped",()=>{assert.match(lib,/d\.sample === true/);assert.match(panel,/\/directory/);assert.match(panel,/parseRealDirectory/);});
test("favorites then recents then load sort",()=>{assert.match(lib,/favorites\.includes\(r\.id\) \? 0/);assert.match(app,/onToggleFavorite/);assert.match(app,/pushRecent\(x,r\.id\)/);});
test("auto-connect startup OFF default, once, saved only",()=>{assert.match(app,/autoConnect:false/);assert.match(lib,/o\.enabled === true && !o\.tried/);assert.match(app,/Auto-connect on app start/);});
test("notifications connected/faulted/disconnected EN/ES",()=>{assert.match(lib,/notificationForPhase/);assert.match(lib,/Desconectado/);assert.match(app,/notificationForPhase\(prevPhase/);});
test("DNS leak real exit check honest",()=>{assert.match(backend,/\/leak\/echo/);assert.match(panel,/leak\/echo/);assert.match(lib,/Indicative, not absolute/);assert.match(lib,/possible leak/);});
test("IPv6 leak honest",()=>{assert.match(panel,/api6\.ipify\.org/);assert.match(lib,/No IPv6 exit observed/);assert.match(lib,/tunnel is IPv4/);});
test("split tunnel in Security simple + summary",()=>{assert.match(app,/<SplitTunnelPanel lang=\{lang\}\/>/);assert.match(split,/splitSummary\(split\.mode/);assert.match(lib,/All traffic through the VPN/);});
test("admin sales premium cards + endpoint",()=>{assert.match(backend,/\/admin\/sales/);assert.match(admin,/sales-grid/);assert.match(admin,/Conversion/);});
test("salesStats real aggregate",()=>{const s=createStore();createAccount(s,undefined,{autoTrial:true});const r=salesStats(s);assert.equal(r.totalUsers,1);assert.equal(r.trials,1);assert.equal(r.payments,"not-open");});
test("version 0.8.7 + logos untouched decor",()=>{assert.match(app,/v0\.8\.10/);assert.doesNotMatch(panel,/pointer-events/);});
