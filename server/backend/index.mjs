// Zero-dependency HTTP server. DATA_FILE=/path/data.json persists grants across restarts.
import { createServer } from "node:http";
import { readFileSync, writeFileSync, renameSync, existsSync } from "node:fs";
import { createStore, createAccount, verifyAccount, health, makeRateLimiter, PLANS, registerDevice, removeDevice, referralCode, applyReferral, adminStats, adminSetPlan, adminListUsers, adminAction, adminBulk, adminLog, serializeStore, deserializeStore, revenueStats, usersCsv, logCsv, adminServers, adminServerAction, directoryOf, recordUsage, usageStats, adminRole, roleCan, totpValid, adminSettings, setAdminSettings, queueNotification, issueAccessToken, verifyAccessToken, accessPublicKey, registerServerPeer, peerSyncPlan, adminPeers, recordSecurityEvent, securityFeed, acknowledgeAlert, acknowledgeAllAlerts, isLockedOut, clearLockout, checkDeviceChurn } from "./core.mjs";
let store = createStore();
const dataFile = process.env.DATA_FILE;
if (dataFile && existsSync(dataFile)) { try { store = deserializeStore(readFileSync(dataFile,"utf8")); console.log("loaded",dataFile); } catch(e){ console.error("DATA_FILE load failed, starting empty",e.message); } }
else if (dataFile) store.persistent = true;
function save(){ if(!dataFile) return; try{ writeFileSync(dataFile+".tmp",serializeStore(store)); renameSync(dataFile+".tmp",dataFile); }catch(e){ console.error("save failed",e.message); } }
const allow = makeRateLimiter(); const port = Number(process.env.PORT || 8080);
function send(res, code, body, type="application/json") {
  res.writeHead(code, { "content-type": type, "access-control-allow-origin": "*",
    "access-control-allow-headers": "content-type, x-admin-token, x-admin-otp",
    "access-control-allow-methods": "GET,POST,OPTIONS" });
  res.end(type==="application/json" ? JSON.stringify(body) : body);
}
function adminGate(req,res,write){
  const role = adminRole(process.env, req.headers["x-admin-token"]);
  if(!role || !roleCan(role,write)){ if(!role) recordSecurityEvent(store,{kind:"admin-login-fail",ip:req.socket.remoteAddress,detail:req.url}); save(); send(res,401,{ok:false,error:role?"Viewer role is read-only.":"Admin disabled or bad token."}); return null; }
  if(write && !totpValid(process.env.ADMIN_TOTP_SECRET, req.headers["x-admin-otp"])){
    recordSecurityEvent(store,{kind:"admin-login-fail",ip:req.socket.remoteAddress,detail:"2fa"}); save(); send(res,401,{ok:false,error:"Admin 2FA code required/invalid (x-admin-otp)."}); return null; }
  return role;
}
const server = createServer((req, res) => {
  const ip = req.socket.remoteAddress || "unknown";
  const url0 = new URL(req.url, "http://localhost");
  // Honeypot: paths no real client uses. Any hit = scanner/probe. Fake 404.
  if (["/admin/login","/.env","/wp-admin","/config","/account/free","/debug"].includes(url0.pathname)) {
    recordSecurityEvent(store, { kind:"honeypot", ip, detail:url0.pathname }); save();
    return send(res, 404, { ok:false, error:"Not found." });
  }
  const lock = isLockedOut(store, ip);
  if (lock.locked && url0.pathname.startsWith("/account")) return send(res, 429, { ok:false, error:"Too many failed attempts — temporarily locked out.", retryAfterMs: lock.retryAfterMs });
  if (!allow(ip)) { recordSecurityEvent(store, { kind:"rate-limit", ip, detail:url0.pathname }); return send(res, 429, { ok:false, error:"Too many requests — wait a minute." }); }
  if (req.method === "OPTIONS") return send(res, 204, {});
  const url = new URL(req.url, "http://localhost");
  if (req.method === "GET" && url.pathname === "/health") return send(res,200,health(store));
  if (req.method === "GET" && url.pathname === "/directory") return send(res,200,directoryOf(store));
  if (req.method === "GET" && url.pathname === "/access/public-key") return send(res,200,accessPublicKey(store,process.env));
  if (req.method === "GET" && url.pathname === "/plans") return send(res,200,{ok:true,payments:"not-open",plans:Object.values(PLANS),note:"Planned pricing — nobody is charged until checkout + real locations are live."});
  if (req.method === "GET" && url.pathname.startsWith("/admin/")) {
    if(!adminGate(req,res,false)) return;
    if (url.pathname === "/admin/stats") return send(res,200,{...adminStats(store),revenue:revenueStats(store),usage:usageStats(store)});
    if (url.pathname === "/admin/revenue") return send(res,200,revenueStats(store));
    if (url.pathname === "/admin/servers") return send(res,200,adminServers(store));
    if (url.pathname === "/admin/usage") return send(res,200,usageStats(store));
    if (url.pathname === "/admin/settings") return send(res,200,adminSettings(store));
    if (url.pathname === "/admin/peers") return send(res,200,adminPeers(store));
    if (url.pathname === "/admin/security") return send(res,200,securityFeed(store,{unackOnly:url.searchParams.get("unack")==="1"}));
    if (url.pathname === "/admin/users") return send(res,200,adminListUsers(store,{status:url.searchParams.get("status")||undefined,plan:url.searchParams.get("plan")||undefined,q:url.searchParams.get("q")||undefined}));
    if (url.pathname === "/admin/users.csv") return send(res,200,usersCsv(store,{status:url.searchParams.get("status")||undefined,plan:url.searchParams.get("plan")||undefined,q:url.searchParams.get("q")||undefined}),"text/csv");
    if (url.pathname === "/admin/log") return send(res,200,adminLog(store));
    if (url.pathname === "/admin/log.csv") return send(res,200,logCsv(store),"text/csv");
    return send(res,404,{ok:false,error:"Not found."});
  }
  const posts=["/account","/account/verify","/account/device","/account/device/remove","/account/referral","/account/access-token","/account/access/verify","/admin/plan","/admin/action","/admin/bulk","/admin/server","/admin/usage","/admin/settings","/admin/peers","/admin/peer-sync","/admin/security/ack","/admin/security/ack-all","/admin/security/unlock"];
  if (req.method === "POST" && posts.includes(url.pathname)) {
    let raw=""; req.on("data",c=>{raw+=c; if(raw.length>4096) req.destroy();});
    req.on("end",()=>{
      if (url.pathname === "/account"){ const r={ok:true,...createAccount(store)}; queueNotification(store,"account-created","pending"); save(); return send(res,201,r); }
      let body={}; try{body=JSON.parse(raw||"{}");}catch{}
      let result;
      if (url.pathname === "/account/access-token") result=issueAccessToken(store,body.accountNumber,body.deviceId,{env:process.env});
      else if (url.pathname === "/account/access/verify") result=verifyAccessToken(store,body.token,{env:process.env,deviceId:body.deviceId||null});
      else if (url.pathname === "/account/device") result=registerDevice(store,body.accountNumber,body.deviceId);
      else if (url.pathname === "/account/device/remove") result=removeDevice(store,body.accountNumber,body.deviceId);
      else if (url.pathname === "/account/referral") result=body.code?applyReferral(store,body.accountNumber,body.code):(verifyAccount(store,body.accountNumber).ok?{ok:true,code:referralCode(body.accountNumber)}:verifyAccount(store,body.accountNumber));
      else if (url.pathname.startsWith("/admin/")) {
        if(!adminGate(req,res,true)) return;
        if (url.pathname === "/admin/plan") result=adminSetPlan(store,body.accountNumber,body.plan);
        else if (url.pathname === "/admin/action"){ result=adminAction(store,body.userId||body.accountNumber,body.action,body); if(result.ok) queueNotification(store,"admin-action",body.action); }
        else if (url.pathname === "/admin/server") result=adminServerAction(store,body.action,body.server||body);
        else if (url.pathname === "/admin/usage") result=recordUsage(store,body.userId||body.accountNumber,body.bytesIn,body.bytesOut,body.serverId);
        else if (url.pathname === "/admin/settings") result=setAdminSettings(store,body);
        else if (url.pathname === "/admin/peers") result=registerServerPeer(store,body.userId||body.accountNumber,body.serverId,body.publicKey);
        else if (url.pathname === "/admin/peer-sync") result=peerSyncPlan(store,body.serverId);
        else if (url.pathname === "/admin/security/ack") result=acknowledgeAlert(store,body.id);
        else if (url.pathname === "/admin/security/ack-all") result=acknowledgeAllAlerts(store);
        else if (url.pathname === "/admin/security/unlock") result=clearLockout(store,body.ipHash);
        else result=adminBulk(store,body.action,body.filter||{},body);
      }
      else result=verifyAccount(store,body.accountNumber);
      // Security tracking: log failed access attempts (hashed IP, no account numbers)
      if (!result.ok && url.pathname.startsWith("/account")) {
        const kind = /signature|tamper/i.test(result.error||"") ? "token-tamper"
          : url.pathname.includes("access") ? "token-invalid" : "access-denied";
        recordSecurityEvent(store, { kind, ip, detail: url.pathname + " " + (result.error||"").slice(0,60) });
      }
      if (result.ok && url.pathname === "/account/device" && body.deviceId)
        checkDeviceChurn(store, result.userId || "acct", body.deviceId, ip);
      save(); return send(res,result.ok?200:400,result);
    }); return;
  }
  return send(res,404,{ok:false,error:"Not found."});
});
server.listen(port,()=>console.log(`wicked-vpn-backend listening on ${port}`));
