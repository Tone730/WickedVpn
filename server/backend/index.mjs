// Zero-dependency HTTP server. DATA_FILE=/path/data.json persists grants across restarts.
import { createServer } from "node:http";
import { loadavg, cpus, totalmem, freemem, uptime } from "node:os";
import { readFileSync, writeFileSync, renameSync, existsSync } from "node:fs";
import { createStore, createAccount, verifyAccount, health, makeRateLimiter, PLANS, registerDevice, removeDevice, referralCode, applyReferral, adminStats, adminSetPlan, adminListUsers, adminAction, adminBulk, adminLog, serializeStore, deserializeStore, revenueStats, usersCsv, logCsv, adminServers, adminServerAction, directoryOf, recordUsage, usageStats, adminRole, roleCan, totpValid, adminSettings, setAdminSettings, queueNotification, issueAccessToken, verifyAccessToken, accessPublicKey, registerServerPeer, peerSyncPlan, adminPeers, recordSecurityEvent, securityFeed, acknowledgeAlert, acknowledgeAllAlerts, isLockedOut, clearLockout, checkDeviceChurn, deliveryStatus, deliverOutbox, testAlert, prometheusMetrics, adminGroups, adminGroupAction, adminCreateInvite, adminInvites, adminRevokeInvite, redeemInvite, oidcConfig, verifyOidcJwt, exportBackup, restoreBackup, verifyStripeWebhook, verifyPayPalWebhook, handlePaymentEvent, adminPayments, reportServerHealth, adminHealth, pickServer, createTicket, userTickets, replyTicket, adminTickets, adminTicketAction, requestConnection, userPortForward, releasePortForward, portForwardSyncPlan, adminPortForwards, hashAccount, transparencyReport, warrantCanary, recordLegalRequest, rejectPersonalFields, adminCreateDedicatedToken, redeemDedicatedToken, adminDedicated, registerEnvServer, serverLoad, parseProcNetDev, salesStats } from "./core.mjs";
import { sendSmtp } from "./smtp.mjs";
import { requiresAdminTotp } from "./security.mjs";
let store = createStore();
const dataFile = process.env.DATA_FILE;
if (dataFile && existsSync(dataFile)) { try { store = deserializeStore(readFileSync(dataFile,"utf8")); console.log("loaded",dataFile); } catch(e){ console.error("DATA_FILE load failed, starting empty",e.message); } }
else if (dataFile) store.persistent = true;
function save(){ if(!dataFile) return; try{ writeFileSync(dataFile+".tmp",serializeStore(store)); renameSync(dataFile+".tmp",dataFile); }catch(e){ console.error("save failed",e.message); } }
const allow = makeRateLimiter(); const allowProvision = makeRateLimiter(10, 60000); const port = Number(process.env.PORT || 8080);
function send(res, code, body, type="application/json") {
  res.writeHead(code, { "content-type": type, "access-control-allow-origin": "*",
    "access-control-allow-headers": "content-type, x-admin-token, x-admin-otp, authorization, stripe-signature",
    "access-control-allow-methods": "GET,POST,OPTIONS" });
  res.end(type==="application/json" ? JSON.stringify(body) : body);
}
let jwksCache = { at:0, jwks:null };
async function oidcRole(req){
  const cfg = oidcConfig(process.env); if(!cfg) return null;
  const auth = String(req.headers.authorization || "");
  if(!auth.startsWith("Bearer ")) return null;
  try {
    if(!jwksCache.jwks || Date.now()-jwksCache.at > 3600e3){
      const disc = await (await fetch(cfg.issuer + "/.well-known/openid-configuration")).json();
      jwksCache = { at:Date.now(), jwks: await (await fetch(disc.jwks_uri)).json() };
    }
    const r = verifyOidcJwt(auth.slice(7), { jwks:jwksCache.jwks, ...cfg });
    return r.ok ? r.role : null;
  } catch { return null; }
}
async function adminGate(req,res,write,superOnly=false){
  const role = adminRole(process.env, req.headers["x-admin-token"]) || await oidcRole(req);
  if(superOnly && role !== "super"){ send(res,403,{ok:false,error:"Super admin only."}); return null; }
  if(!role || !roleCan(role,write)){ if(!role) recordSecurityEvent(store,{kind:"admin-login-fail",ip:req.socket.remoteAddress,detail:req.url}); save(); send(res,401,{ok:false,error:role?"Viewer role is read-only.":"Admin disabled or bad token."}); return null; }
  if (requiresAdminTotp(req, write, Boolean(adminRole(process.env, req.headers["x-admin-token"]))) && !totpValid(process.env.ADMIN_TOTP_SECRET, req.headers["x-admin-otp"])){
    recordSecurityEvent(store,{kind:"admin-login-fail",ip:req.socket.remoteAddress,detail:"2fa"}); save(); send(res,401,{ok:false,error:"Admin 2FA code required/invalid (x-admin-otp)."}); return null; }
  return role;
}
const server = createServer(async (req, res) => {
  // Behind Caddy every socket is loopback; real client is X-Forwarded-For
  // (only trusted from loopback, i.e. our own reverse proxy).
  const sock = req.socket.remoteAddress || "unknown";
  const xff = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim();
  const ip = (sock === "127.0.0.1" || sock === "::1") && xff ? xff : sock;
  const localSync = (sock === "127.0.0.1" || sock === "::1") && !xff;
  const url0 = new URL(req.url, "http://localhost");
  // Honeypot: paths no real client uses. Any hit = scanner/probe. Fake 404.
  if (["/admin/login","/.env","/wp-admin","/config","/account/free","/debug"].includes(url0.pathname)) {
    recordSecurityEvent(store, { kind:"honeypot", ip, detail:url0.pathname }); save();
    return send(res, 404, { ok:false, error:"Not found." });
  }
  const lock = isLockedOut(store, ip);
  if (lock.locked && url0.pathname.startsWith("/account")) return send(res, 429, { ok:false, error:"Too many failed attempts — temporarily locked out.", retryAfterMs: lock.retryAfterMs });
  if ((url0.pathname === "/account/connect" || url0.pathname === "/account") && !allowProvision(ip)) { recordSecurityEvent(store, { kind:"rate-limit", ip, detail:"provision "+url0.pathname }); return send(res, 429, { ok:false, error:"Too many provisioning attempts — wait a minute." }); }
  if (!localSync && !allow(ip)) { recordSecurityEvent(store, { kind:"rate-limit", ip, detail:url0.pathname }); return send(res, 429, { ok:false, error:"Too many requests — wait a minute." }); }
  if (req.method === "OPTIONS") return send(res, 204, {});
  const url = new URL(req.url, "http://localhost");
  if (req.method === "GET" && url.pathname === "/health") return send(res,200,health(store));
  if (req.method === "GET" && url.pathname === "/speedtest") {
    // Real download test against THIS server (capped, rate-limited above).
    // Incompressible-ish payload so Mbps math is honest, no-store.
    const bytes = Math.min(25_000_000, Math.max(10_000, Number(url.searchParams.get("bytes")) || 2_000_000));
    const buf = Buffer.alloc(bytes);
    for (let i = 0; i < bytes; i += 4096) buf.writeUInt32LE((i * 2654435761) >>> 0, i);
    res.writeHead(200, { "content-type": "application/octet-stream", "content-length": bytes,
      "cache-control": "no-store", "access-control-allow-origin": "*" });
    return res.end(buf);
  }
  if (req.method === "GET" && url.pathname === "/ping") {
    res.writeHead(200, { "content-type":"application/json", "cache-control":"no-store", "access-control-allow-origin":"*" });
    return res.end(JSON.stringify({ ok:true, serverTime:Date.now() }));
  }
  if (req.method === "GET" && url.pathname === "/server/load") {
    let net = { netRxBytes:null, netTxBytes:null };
    try { net = parseProcNetDev(readFileSync("/proc/net/dev","utf8")); } catch { /* non-Linux dev box */ }
    return send(res,200,serverLoad(store,{ load1:loadavg()[0], cpus:cpus().length,
      memTotal:totalmem(), memFree:freemem(), uptimeSec:uptime(), ...net }));
  }
  if (req.method === "POST" && url.pathname === "/speedtest/upload") {
    // Real upload test: count + discard, hard cap, nothing stored.
    let bytes=0, over=false;
    req.on("data",c=>{ bytes+=c.length; if(bytes>5_000_000){ over=true; req.destroy(); } });
    req.on("end",()=>{ if(!over) send(res,200,{ ok:true, bytes }); });
    req.on("error",()=>{ if(over && !res.headersSent) send(res,413,{ ok:false, error:"Upload test capped at 5 MB." }); });
    return;
  }
  if (req.method === "GET" && url.pathname === "/leak/echo") {
    // Real exit-IP echo for the in-app leak check. Returns only the
    // caller's own IP back to them; nothing stored, nothing logged.
    const xff=String(req.headers["x-forwarded-for"]||"").split(",")[0].trim();
    const ip=xff||req.socket.remoteAddress||"";
    return send(res,200,{ ok:true, ip, family: ip.includes(":")?6:4 });
  }
  if (req.method === "GET" && url.pathname === "/directory") return send(res,200,directoryOf(store));
  if (req.method === "GET" && url.pathname === "/directory/best") { const r=pickServer(store,{country:url.searchParams.get("country")||undefined,city:url.searchParams.get("city")||undefined,kind:url.searchParams.get("kind")||undefined,category:url.searchParams.get("category")||undefined}); return send(res,r.ok?200:404,r); }
  if (req.method === "GET" && url.pathname === "/access/public-key") return send(res,200,accessPublicKey(store,process.env));
  if (req.method === "GET" && url.pathname === "/transparency") return send(res,200,transparencyReport(store));
  if (req.method === "GET" && url.pathname === "/warrant-canary") return send(res,200,warrantCanary(process.env));
  if (req.method === "GET" && url.pathname === "/plans") return send(res,200,{ok:true,payments:"not-open",plans:Object.values(PLANS),note:"Planned pricing — nobody is charged until checkout + real locations are live."});
  if (req.method === "GET" && url.pathname === "/metrics") {
    const mt = process.env.METRICS_TOKEN;
    const bearer = String(req.headers.authorization||"").replace(/^Bearer /,"");
    if(!(mt && bearer === mt) && !(await adminGate(req,res,false))) return;
    return send(res,200,prometheusMetrics(store),"text/plain; version=0.0.4");
  }
  if (req.method === "GET" && url.pathname.startsWith("/admin/")) {
    const superOnly = url.pathname === "/admin/backup";
    if(!(await adminGate(req,res,false,superOnly))) return;
    if (url.pathname === "/admin/backup") return send(res,200,exportBackup(store));
    if (url.pathname === "/admin/groups") return send(res,200,adminGroups(store));
    if (url.pathname === "/admin/invites") return send(res,200,adminInvites(store));
    if (url.pathname === "/admin/delivery") return send(res,200,deliveryStatus(store,process.env));
    if (url.pathname === "/admin/stats") return send(res,200,{...adminStats(store),revenue:revenueStats(store),usage:usageStats(store)});
    if (url.pathname === "/admin/revenue") return send(res,200,revenueStats(store));
    if (url.pathname === "/admin/sales") return send(res,200,salesStats(store));
    if (url.pathname === "/admin/servers") return send(res,200,adminServers(store));
    if (url.pathname === "/admin/usage") return send(res,200,usageStats(store));
    if (url.pathname === "/admin/settings") return send(res,200,adminSettings(store));
    if (url.pathname === "/admin/peers") return send(res,200,adminPeers(store));
    if (url.pathname === "/admin/security") return send(res,200,securityFeed(store,{unackOnly:url.searchParams.get("unack")==="1"}));
    if (url.pathname === "/admin/users") return send(res,200,adminListUsers(store,{status:url.searchParams.get("status")||undefined,plan:url.searchParams.get("plan")||undefined,q:url.searchParams.get("q")||undefined}));
    if (url.pathname === "/admin/users.csv") return send(res,200,usersCsv(store,{status:url.searchParams.get("status")||undefined,plan:url.searchParams.get("plan")||undefined,q:url.searchParams.get("q")||undefined}),"text/csv");
    if (url.pathname === "/admin/port-forwards") return send(res,200,adminPortForwards(store));
    if (url.pathname === "/admin/tickets") return send(res,200,adminTickets(store,{status:url.searchParams.get("status")||undefined}));
    if (url.pathname === "/admin/payments") return send(res,200,adminPayments(store));
    if (url.pathname === "/admin/health") return send(res,200,adminHealth(store));
    if (url.pathname === "/admin/dedicated") return send(res,200,adminDedicated(store));
    if (url.pathname === "/admin/log") return send(res,200,adminLog(store));
    if (url.pathname === "/admin/log.csv") return send(res,200,logCsv(store),"text/csv");
    return send(res,404,{ok:false,error:"Not found."});
  }
  const posts=["/account","/account/verify","/account/device","/account/device/remove","/account/referral","/account/access-token","/account/access/verify","/admin/plan","/admin/action","/admin/bulk","/admin/server","/admin/usage","/admin/settings","/admin/peers","/admin/peer-sync","/admin/security/ack","/admin/security/ack-all","/admin/security/unlock","/admin/group","/admin/invite","/admin/invite/revoke","/account/invite/redeem","/admin/backup/restore","/admin/alerts/test","/admin/outbox/flush","/webhooks/stripe","/webhooks/paypal","/support/ticket","/support/tickets","/support/reply","/admin/ticket","/admin/server-health","/account/connect","/account/port-forward","/account/port-forward/release","/admin/port-forward-sync","/admin/legal-request","/admin/dedicated-token","/account/dedicated-token"];
  if (req.method === "POST" && posts.includes(url.pathname)) {
    let raw=""; const maxBody = url.pathname==="/admin/backup/restore" ? 5_000_000 : url.pathname.startsWith("/webhooks/") ? 262144 : 8192; req.on("data",c=>{raw+=c; if(raw.length>maxBody) req.destroy();});
    req.on("end",async ()=>{
      let body={}; try{body=JSON.parse(raw||"{}");}catch{}
      if (url.pathname === "/account"){ const chk=rejectPersonalFields(body); if(!chk.ok) return send(res,400,chk);
        const r={ok:true,...createAccount(store,undefined,body)}; queueNotification(store,"account-created","pending"); save(); return send(res,201,r); }
      let result;
      if (url.pathname === "/webhooks/stripe") {
        const v = verifyStripeWebhook(raw, req.headers["stripe-signature"], process.env.STRIPE_WEBHOOK_SECRET);
        if(!v.ok){ recordSecurityEvent(store,{kind:"payment-webhook-fail",ip,detail:"stripe "+v.error.slice(0,60)}); save(); return send(res,400,v); }
        result = handlePaymentEvent(store,"stripe",v.event); save();
        deliverOutbox(store,process.env,{smtpFn:sendSmtp}).then(()=>save()).catch(()=>{});
        return send(res,result.ok?200:400,result);
      }
      if (url.pathname === "/webhooks/paypal") {
        const v = await verifyPayPalWebhook(body, req.headers, process.env);
        if(!v.ok){ recordSecurityEvent(store,{kind:"payment-webhook-fail",ip,detail:"paypal "+v.error.slice(0,60)}); save(); return send(res,400,v); }
        result = handlePaymentEvent(store,"paypal",v.event); save();
        deliverOutbox(store,process.env,{smtpFn:sendSmtp}).then(()=>save()).catch(()=>{});
        return send(res,result.ok?200:400,result);
      }
      if (url.pathname === "/support/ticket") result=createTicket(store,body.accountNumber,body.subject,body.message);
      else if (url.pathname === "/support/tickets") result=userTickets(store,body.accountNumber);
      else if (url.pathname === "/support/reply") result=replyTicket(store,body.accountNumber,body.ticketId,body.message);
      else if (url.pathname === "/account/connect") result=requestConnection(store,body.accountNumber,body.deviceId,{serverId:body.serverId,country:body.country,city:body.city,kind:body.kind,category:body.category,clientPublicKey:body.clientPublicKey,pathMtu:body.pathMtu,portForward:body.portForward,env:process.env});
      else if (url.pathname === "/account/port-forward") result=userPortForward(store,body.accountNumber,body);
      else if (url.pathname === "/account/port-forward/release"){ const v=verifyAccount(store,body.accountNumber); result=v.ok?releasePortForward(store,hashAccount(body.accountNumber).slice(0,12),body.id):v; }
      else if (url.pathname === "/account/access-token") result=issueAccessToken(store,body.accountNumber,body.deviceId,{env:process.env});
      else if (url.pathname === "/account/access/verify") result=verifyAccessToken(store,body.token,{env:process.env,deviceId:body.deviceId||null});
      else if (url.pathname === "/account/device") result=registerDevice(store,body.accountNumber,body.deviceId);
      else if (url.pathname === "/account/device/remove") result=removeDevice(store,body.accountNumber,body.deviceId);
      else if (url.pathname === "/account/referral") result=body.code?applyReferral(store,body.accountNumber,body.code):(verifyAccount(store,body.accountNumber).ok?{ok:true,code:referralCode(body.accountNumber)}:verifyAccount(store,body.accountNumber));
      else if (url.pathname === "/account/invite/redeem") result=redeemInvite(store,body.accountNumber,body.code);
      else if (url.pathname === "/account/dedicated-token") result=redeemDedicatedToken(store,body.accountNumber,body.token);
      else if (url.pathname.startsWith("/admin/")) {
        if(!(await adminGate(req,res,true,url.pathname==="/admin/backup/restore"))) return;
        if (url.pathname === "/admin/group") result=adminGroupAction(store,body.action,body.group||body);
        else if (url.pathname === "/admin/invite") result=adminCreateInvite(store,body);
        else if (url.pathname === "/admin/invite/revoke") result=adminRevokeInvite(store,body.id);
        else if (url.pathname === "/admin/backup/restore") result=restoreBackup(store,body.backup||body);
        else if (url.pathname === "/admin/alerts/test") result=testAlert(store);
        else if (url.pathname === "/admin/outbox/flush") result=await deliverOutbox(store,process.env,{smtpFn:sendSmtp});
        else if (url.pathname === "/admin/plan") result=adminSetPlan(store,body.accountNumber,body.plan);
        else if (url.pathname === "/admin/action"){ result=adminAction(store,body.userId||body.accountNumber,body.action,body); if(result.ok) queueNotification(store,"admin-action",body.action); }
        else if (url.pathname === "/admin/server") result=adminServerAction(store,body.action,body.server||body);
        else if (url.pathname === "/admin/usage") result=recordUsage(store,body.userId||body.accountNumber,body.bytesIn,body.bytesOut,body.serverId);
        else if (url.pathname === "/admin/settings") result=setAdminSettings(store,body);
        else if (url.pathname === "/admin/peers") result=registerServerPeer(store,body.userId||body.accountNumber,body.serverId,body.publicKey);
        else if (url.pathname === "/admin/peer-sync") result=peerSyncPlan(store,body.serverId);
        else if (url.pathname === "/admin/security/ack") result=acknowledgeAlert(store,body.id);
        else if (url.pathname === "/admin/security/ack-all") result=acknowledgeAllAlerts(store);
        else if (url.pathname === "/admin/security/unlock") result=clearLockout(store,body.ipHash);
        else if (url.pathname === "/admin/ticket") result=adminTicketAction(store,body.ticketId,body.action,body);
        else if (url.pathname === "/admin/server-health") result=reportServerHealth(store,body.serverId,body);
        else if (url.pathname === "/admin/port-forward-sync") result=portForwardSyncPlan(store,body.serverId);
        else if (url.pathname === "/admin/legal-request") result=recordLegalRequest(store,body);
        else if (url.pathname === "/admin/dedicated-token") result=adminCreateDedicatedToken(store,body);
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
      save(); deliverOutbox(store,process.env,{smtpFn:sendSmtp}).then(()=>save()).catch(()=>{}); return send(res,result.ok?200:400,result);
    }); return;
  }
  return send(res,404,{ok:false,error:"Not found."});
});
const reg = registerEnvServer(store, process.env);
if (reg.ok) console.log(`registered own server ${reg.server.id} ${reg.server.host}:${reg.server.port}`);
else if (process.env.WICKED_SERVER_HOST || process.env.WICKED_SERVER_WG_PUBLIC_KEY) console.error(reg.error);
save(); // Persist self-registration immediately, including across a first restart.
setInterval(() => {
  const refreshed = registerEnvServer(store, process.env);
  if (refreshed.ok) save(); // Keep server health timestamps durable.
}, 60000).unref();
server.listen(port, process.env.HOST || "127.0.0.1", ()=>console.log(`wicked-vpn-backend listening on ${process.env.HOST || "127.0.0.1"}:${port}`)); // loopback only behind Caddy HTTPS
