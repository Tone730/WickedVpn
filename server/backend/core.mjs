// Wicked VPN account backend core — pure logic, zero dependencies.
// Anonymous accounts only: no email, no name. The account number is the
// credential (Mullvad-style); only its SHA-256 hash is stored server-side.
// In-memory store for beta/free hosting — data resets on restart until a
// real database is attached. Never log account numbers.
import { createHash, randomInt, timingSafeEqual, createHmac, generateKeyPairSync, createPrivateKey, createPublicKey, sign as cryptoSign, verify as cryptoVerify, randomBytes } from "node:crypto";

export function hashAccount(number) {
  return createHash("sha256").update(String(number).replace(/\D/g, "")).digest("hex");
}
export function generateAccountNumber(rand = randomInt) {
  let digits = "";
  while (digits.length < 16) digits += String(rand(0, 10000)).padStart(4, "0");
  return digits.slice(0, 16);
}
export function formatAccount(number) {
  return String(number).replace(/\D/g, "").replace(/(\d{4})(?=\d)/g, "$1 ");
}
export function validAccountNumber(number) {
  return /^\d{16}$/.test(String(number ?? "").replace(/[\s-]/g, ""));
}

export function createStore() { return { accounts: new Map(), created: 0 }; }

// No personal fields exist in the account model — by design there is nowhere
// to put a name/email/phone/address, so none can leak or be handed over.
export const PERSONAL_FIELDS = ["name","email","phone","address","password","username","dob","dateOfBirth","firstName","lastName","billingName"];
export function rejectPersonalFields(body = {}){
  const found = PERSONAL_FIELDS.filter(f => body && typeof body === "object" && f in body && body[f] !== undefined && body[f] !== null && body[f] !== "");
  return found.length ? { ok:false, error:`Wicked accounts are anonymous numbers only — do not send personal fields (${found.join(", ")}). Nothing was stored.` } : { ok:true };
}
export function scrubPersonalText(text){
  // Support tickets / admin notes: strip things users paste by accident.
  return String(text ?? "")
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[email-redacted]")
    .replace(/\b(?:\d[ -]?){15,16}\b/g, "[number-redacted]")
    .replace(/\+?\d[\d\s().-]{7,}\d/g, m => m.replace(/\D/g,"").length >= 10 ? "[phone-redacted]" : m);
}
export const RETENTION = { securityEventsDays:30, acknowledgedAlertsDays:30, adminLogDays:90,
  sentOutboxDays:7, closedTicketsDays:30, paymentEventDays:2555, accountCreatedGranularity:"day" };
export function pruneStore(store, now = Date.now()){
  const cut = d => now - d*864e5; let pruned = 0;
  const keep = (arr, fn) => { if(!Array.isArray(arr)) return arr; const k = arr.filter(fn); pruned += arr.length-k.length; return k; };
  store.securityEvents = keep(store.securityEvents, e => e.at > cut(RETENTION.securityEventsDays));
  store.securityAlerts = keep(store.securityAlerts, a => !a.acknowledged || (a.acknowledgedAt ?? a.at) > cut(RETENTION.acknowledgedAlertsDays));
  store.adminLog = keep(store.adminLog, l => l.at > cut(RETENTION.adminLogDays));
  store.outbox = keep(store.outbox, o => !o.sent || (o.sentAt ?? o.at) > cut(RETENTION.sentOutboxDays));
  store.tickets = keep(store.tickets, t => t.status !== "closed" || t.updatedAt > cut(RETENTION.closedTicketsDays));
  store.paymentEvents = keep(store.paymentEvents, e => e.at > cut(RETENTION.paymentEventDays));
  for(const a of store.accounts?.values() ?? []){ if(a.lastSeenAt != null){ a.lastSeenAt = null; pruned++; } }
  store.lockouts = Object.fromEntries(Object.entries(store.lockouts ?? {}).filter(([,u]) => u > now));
  return { ok:true, pruned, retention: RETENTION };
}
export function createAccount(store, rand, body = {}) {
  const check = rejectPersonalFields(body); if(!check.ok) return check;
  let number = generateAccountNumber(rand);
  while (store.accounts.has(hashAccount(number))) number = generateAccountNumber(rand);
  // createdAt rounded to the UTC day: no per-user connection/signup timeline.
  const day = Math.floor(Date.now()/864e5)*864e5;
  store.accounts.set(hashAccount(number), { createdAt: day, plan: "none", devices: 0, status: body.autoTrial ? "active" : "pending", planExpiresAt: null, trialPlan: body.autoTrial ? "pro" : null, trialEndsAt: body.autoTrial ? Date.now() + 7*864e5 : null, note: body.autoTrial ? "auto-trial" : "" });
  store.created++;
  return { accountNumber: formatAccount(number),
    note: "Save this number — it is your only login. 7-day Pro trial active, connect right away." };
}
export function verifyAccount(store, number) {
  if (!validAccountNumber(number)) return { ok: false, error: "Account number must be 16 digits." };
  const hash = hashAccount(number);
  for (const key of store.accounts.keys()) {
    const a = Buffer.from(key), b = Buffer.from(hash);
    if (a.length === b.length && timingSafeEqual(a, b)) {
      const acct = store.accounts.get(key);
      return { ok: true, plan: effectivePlan(acct, Date.now(), store), basePlan: acct.plan, status: acct.status ?? "active", access: accessState(acct, Date.now(), store), trialEndsAt: acct.trialEndsAt ?? null, planExpiresAt: acct.planExpiresAt ?? null, devices: acct.devices,
        note: acct.plan === "none" ? "No paid plan — payments are not open yet." : undefined };
    }
  }
  return { ok: false, error: "Account not found." };
}

// Directory is SAMPLE until real servers are provisioned (docs/GO_LIVE.md).
export const SAMPLE_DIRECTORY = [
  { id: "us-nyc-dc", country: "United States", city: "New York", kind: "datacenter", sample: true, host: null, port: null },
  { id: "gb-lon-dc", country: "United Kingdom", city: "London", kind: "datacenter", sample: true, host: null, port: null },
  { id: "de-fra-dc", country: "Germany", city: "Frankfurt", kind: "datacenter", sample: true, host: null, port: null },
];
export function health(store) {
  return { ok: true, service: "wicked-vpn-backend", version: "0.8.10",
    accounts: store.accounts.size, directorySample: !(store.servers??[]).some(x=>x.enabled&&x.host&&x.wgPublicKey),
    payments: "not-open", storage: store.persistent ? "file (DATA_FILE, survives restart)" : "in-memory (set DATA_FILE to persist)" };
}

// Tiny fixed-window rate limit per IP (beta-grade, honest limits in README).
export function makeRateLimiter(limit = 30, windowMs = 60000) {
  const hits = new Map();
  return (ip, now = Date.now()) => {
    const rec = hits.get(ip);
    if (!rec || now - rec.start >= windowMs) { hits.set(ip, { start: now, count: 1 }); return true; }
    rec.count++;
    return rec.count <= limit;
  };
}

// --- Sellable pack v0.2.6: plans, device limits, referrals, admin ---
export const PLANS = {
  none:  { id:"none",  priceUsd:0, devices:1,  paid:false, dataLimitBytes:0 },
  free:  { id:"free",  priceUsd:0, devices:1,  paid:false, dataLimitBytes:10_000_000_000 },
  basic: { id:"basic", priceUsd:3, devices:5,  paid:true, dataLimitBytes:500_000_000_000 },
  pro:   { id:"pro",   priceUsd:5, devices:10, paid:true, dataLimitBytes:null },
};
export function planOf(acct){ return PLANS[acct?.plan] ?? PLANS.none; }
export function hashDeviceId(deviceId){ return "h:" + createHash("sha256").update("wicked-device|" + String(deviceId)).digest("hex").slice(0,32); }
export function registerDevice(store, number, deviceId){
  const v = verifyAccount(store, number); if(!v.ok) return v;
  if(!/^[A-Za-z0-9_-]{8,64}$/.test(String(deviceId??""))) return {ok:false,error:"Invalid device id."};
  const acct = store.accounts.get(hashAccount(number));
  const acc = accessState(acct, Date.now(), store); if (acc !== "active") return { ok:false, error:`Access ${acc}. Contact admin.`, access: acc };
  const plan = PLANS[effectivePlan(acct, Date.now(), store)] ?? PLANS.none;
  if (plan.id === "none") return { ok:false, error:"No active plan. Contact admin.", access: acc };
  acct.deviceIds ??= new Set();
  const dh = hashDeviceId(deviceId); // raw device id never stored
  if(!acct.deviceIds.has(dh) && acct.deviceIds.size >= plan.devices)
    return {ok:false,error:`Device limit reached (${plan.devices} on ${plan.id}). Remove a device or upgrade.`,limit:plan.devices};
  acct.deviceIds.add(dh); acct.devices = acct.deviceIds.size;
  return {ok:true,devices:acct.devices,limit:plan.devices,plan:plan.id,userId:userIdOf(hashAccount(number))};
}
export function removeDevice(store, number, deviceId){
  const v = verifyAccount(store, number); if(!v.ok) return v;
  const acct = store.accounts.get(hashAccount(number));
  acct.deviceIds?.delete(hashDeviceId(deviceId)); acct.deviceIds?.delete(deviceId); acct.devices = acct.deviceIds?.size ?? 0;
  return {ok:true,devices:acct.devices};
}
// Referrals: code is derived, never reveals account number.
export function referralCode(number){
  return "WICKED-" + hashAccount(number).slice(0,8).toUpperCase();
}
export function applyReferral(store, number, code){
  const v = verifyAccount(store, number); if(!v.ok) return v;
  if(!/^WICKED-[0-9A-F]{8}$/.test(String(code??"").toUpperCase())) return {ok:false,error:"Invalid referral code."};
  if(code.toUpperCase() === referralCode(number)) return {ok:false,error:"Cannot refer yourself."};
  const acct = store.accounts.get(hashAccount(number));
  if(acct.referredBy) return {ok:false,error:"Referral already applied."};
  acct.referredBy = code.toUpperCase();
  store.referrals = (store.referrals??0)+1;
  return {ok:true,note:"Referral recorded. Rewards apply when paid plans open — none promised yet."};
}
// Admin: token from env only, timing-safe. No token configured = disabled.
export function adminAuthorized(envToken, given){
  if(!envToken || !given) return false;
  const a=Buffer.from(String(envToken)), b=Buffer.from(String(given));
  return a.length===b.length && timingSafeEqual(a,b);
}
// v0.7.3 admin sales/stats premium aggregate: MRR, trials, conversion.
// Estimate only until checkout opens — said in the payload, never faked.
export function salesStats(store, now=Date.now()){
  const rev=revenueStats(store,now); let trials=0, active=0, pending=0;
  for(const a of store.accounts.values()){
    if(a.trialEndsAt && a.trialEndsAt>now && accessState(a,now,store)==="active") trials++;
    if(accessState(a,now,store)==="active") active++;
    if(a.status==="pending") pending++;
  }
  const total=store.accounts.size;
  return { ok:true, ...rev, trials, activeUsers:active, pendingUsers:pending, totalUsers:total,
    conversionPct: total?Math.round(rev.payingUsers/total*1000)/10:0,
    servers:(store.servers??[]).filter(x=>x.enabled).length };
}
export function adminStats(store){
  const byPlan={}; let devices=0;
  for(const a of store.accounts.values()){ byPlan[a.plan]=(byPlan[a.plan]??0)+1; devices+=a.deviceIds?.size??0; }
  return {ok:true,accounts:store.accounts.size,created:store.created,byPlan,devices,
    referrals:store.referrals??0,payments:"not-open",storage:"in-memory (resets on restart)"};
}
export function adminSetPlan(store, number, plan){
  if(!PLANS[plan] || plan==="none") return {ok:false,error:"Unknown plan."};
  const v=verifyAccount(store,number); if(!v.ok) return v;
  const a=store.accounts.get(hashAccount(number)); a.plan=plan; a.status="active"; a.accessEpoch=(a.accessEpoch??0)+1;
  return {ok:true,plan,note:"Manual grant (admin). Real billing via Stripe/PayPal webhooks when payments open."};
}

// --- Full admin panel v0.2.7: users, approve/deny, free grants, plans, trials ---
export const STATUSES = ["pending","active","denied","suspended"];
export function userIdOf(hash){ return String(hash).slice(0,12); }
const PLAN_RANK = { none:0, free:1, basic:2, pro:3 };
export function groupOf(store, acct){ return store?.groups?.find(g => g.id === acct?.groupId) ?? null; }
export function effectivePlan(acct, now = Date.now(), store = null){
  if(!acct) return "none";
  if(acct.trialPlan && acct.trialEndsAt && acct.trialEndsAt > now) return acct.trialPlan;
  const candidates = [];
  if(!(acct.planExpiresAt && acct.planExpiresAt <= now)) candidates.push(acct.plan ?? "none");
  const g = groupOf(store, acct); if(g?.plan) candidates.push(g.plan);
  return candidates.sort((a,b)=>(PLAN_RANK[b]??0)-(PLAN_RANK[a]??0))[0] ?? "none";
}
export function accessState(acct, now = Date.now(), store = null){
  if(!acct) return "denied";
  if(acct.status === "denied") return "denied";
  if(acct.status === "suspended") return "suspended";
  if(acct.planExpiresAt && acct.planExpiresAt <= now && !(acct.trialEndsAt > now) && !groupOf(store,acct)?.plan) return "expired";
  if(acct.status === "pending") return "pending";
  return "active";
}
function findAcct(store, ref){
  // ref = account number (16 digits) OR admin user id (12 hex chars of hash)
  const r = String(ref ?? "").trim();
  if(validAccountNumber(r)){ const h = hashAccount(r); return store.accounts.has(h) ? [h, store.accounts.get(h)] : [null,null]; }
  if(/^[0-9a-f]{12}$/i.test(r)) for(const [h,a] of store.accounts) if(userIdOf(h) === r.toLowerCase()) return [h,a];
  return [null,null];
}
export function adminListUsers(store, { status, plan, q } = {}, now = Date.now()){
  let users = [...store.accounts.entries()].map(([h,a]) => ({
    id: userIdOf(h), status: a.status ?? "active", access: accessState(a,now,store),
    plan: effectivePlan(a,now,store), basePlan: a.plan, trialPlan: a.trialPlan ?? null,
    trialEndsAt: a.trialEndsAt ?? null, planExpiresAt: a.planExpiresAt ?? null,
    devices: a.deviceIds?.size ?? a.devices ?? 0, deviceLimit: (PLANS[effectivePlan(a,now,store)] ?? PLANS.none).devices,
    createdAt: a.createdAt, lastSeenAt: a.lastSeenAt ?? null, note: a.note ?? "", referredBy: a.referredBy ?? null,
    groupId: a.groupId ?? null, dataUsedBytes: a.dataUsedBytes ?? 0, dataLimitBytes: dataLimitOf(store,a,now), accessEpoch: a.accessEpoch ?? 0, peers: (store.peers ?? []).filter(p => p.userId === userIdOf(h)).length }));
  if(status) users = users.filter(u => u.status === status || u.access === status);
  if(plan) users = users.filter(u => u.plan === plan);
  if(q) users = users.filter(u => u.id.includes(String(q).toLowerCase()) || u.note.toLowerCase().includes(String(q).toLowerCase()));
  users.sort((x,y) => y.createdAt - x.createdAt);
  return { ok:true, count: users.length, users,
    note:"Account numbers are never shown — only hash-prefix ids." };
}
function logAdmin(store, action, id, detail){
  store.adminLog ??= []; store.adminLog.push({ at: Date.now(), action, userId: id, detail: detail ?? "" });
  if(store.adminLog.length > 500) store.adminLog.splice(0, store.adminLog.length - 500);
}
export function adminAction(store, ref, action, opts = {}, now = Date.now()){
  const [hash, acct] = findAcct(store, ref);
  if(!acct) return { ok:false, error:"User not found (use id from user list or account number)." };
  const id = userIdOf(hash), days = Math.min(3650, Math.max(0, Number(opts.days) || 0));
  const until = days ? now + days*864e5 : null;
  switch(action){
    case "approve": acct.status = "active"; break;
    case "deny": acct.status = "denied"; break;
    case "suspend": acct.status = "suspended"; break;
    case "reactivate": acct.status = "active"; break;
    case "grant-free": acct.status = "active"; acct.plan = "free"; acct.planExpiresAt = until; acct.trialPlan=null; acct.trialEndsAt=null; break;
    case "set-plan": {
      if(!PLANS[opts.plan]) return { ok:false, error:"Unknown plan (free/basic/pro/none)." };
      acct.plan = opts.plan; acct.planExpiresAt = opts.plan === "none" ? null : until; acct.trialPlan=null; acct.trialEndsAt=null;
      if(opts.plan !== "none") acct.status = "active"; break; }
    case "start-trial": {
      const plan = opts.plan || "pro"; if(!PLANS[plan] || plan === "none") return { ok:false, error:"Unknown trial plan." };
      acct.trialPlan = plan; acct.trialEndsAt = now + (days || 7)*864e5; acct.status = "active"; break; }
    case "end-trial": acct.trialPlan = null; acct.trialEndsAt = null; break;
    case "extend": { const base = Math.max(now, acct.planExpiresAt || 0); acct.planExpiresAt = base + (days || 30)*864e5; acct.status = "active"; break; }
    case "revoke": acct.plan = "none"; acct.planExpiresAt = null; acct.trialPlan = null; acct.trialEndsAt = null; acct.status = "denied"; break;
    case "set-note": acct.note = scrubPersonalText(opts.note ?? "").slice(0,200); break;
    case "remove-devices": acct.deviceIds?.clear(); acct.devices = 0; break;
    case "set-data-limit": { const gb = Number(opts.dataLimitGb); acct.dataLimitBytes = opts.dataLimitGb === null || gb < 0 ? null : Math.round(gb * 1e9); break; }
    case "reset-usage": acct.dataUsedBytes = 0; acct.usagePeriodStart = now; break;
    case "set-group": { if(opts.groupId && !groupOf(store,{groupId:opts.groupId})) return {ok:false,error:"Group not found."};
      acct.groupId = opts.groupId || null; if(acct.groupId) acct.status = "active"; break; }
    case "delete": removePeersForUser(store, id, "deleted"); store.accounts.delete(hash); logAdmin(store, action, id); return { ok:true, action, userId:id, deleted:true };
    default: return { ok:false, error:`Unknown action: ${action}` };
  }
  if (["approve","deny","suspend","reactivate","grant-free","set-plan","start-trial","end-trial","extend","revoke","remove-devices","set-data-limit","reset-usage","set-group"].includes(action))
    acct.accessEpoch = (acct.accessEpoch ?? 0) + 1; // old access tokens die instantly
  if (["deny","suspend","revoke"].includes(action)) removePeersForUser(store, id, action);
  logAdmin(store, action, id, opts.plan || (days ? `${days}d` : ""));
  const u = adminListUsers(store, {}, now).users.find(x => x.id === id);
  return { ok:true, action, user: u };
}
export function adminBulk(store, action, filter = {}, opts = {}, now = Date.now()){
  if(!["approve","deny","grant-free","start-trial"].includes(action)) return { ok:false, error:"Bulk supports approve/deny/grant-free/start-trial." };
  const targets = adminListUsers(store, filter, now).users;
  let done = 0; for(const u of targets) if(adminAction(store, u.id, action, opts, now).ok) done++;
  return { ok:true, action, affected: done };
}
export function adminLog(store){ return { ok:true, log: [...(store.adminLog ?? [])].reverse().slice(0,100) }; }

// --- v0.2.8 admin research round (wg-easy/Outline/Netmaker/Mysterium gaps) ---
// Persistence: serialize whole store to JSON file (DATA_FILE). Grants survive restart.
export function serializeStore(store){
  pruneStore(store);
  return JSON.stringify({ created: store.created||0, referrals: store.referrals||0,
    accounts:[...store.accounts.entries()].map(([h,a])=>{ const {lastSeenAt, ...rest}=a; return [h,{...rest,deviceIds:[...(a.deviceIds??[])].map(d=>String(d).startsWith("h:")?d:hashDeviceId(d))}]; }),
    adminLog: store.adminLog??[], servers: store.servers??[], usageTotals: store.usageTotals??null,
    settings: store.settings??{}, outbox: store.outbox??[], peers: store.peers??[], peerRemovals: store.peerRemovals??[],
    securityEvents: store.securityEvents??[], securityAlerts: store.securityAlerts??[], lockouts: store.lockouts??{}, groups: store.groups??[], invites: store.invites??[], tickets: store.tickets??[], paymentEvents: store.paymentEvents??[], portForwards: store.portForwards??[], pfRemovals: store.pfRemovals??[], legalRequests: store.legalRequests??[], dedicatedTokens: store.dedicatedTokens??[] });
}
export function deserializeStore(json){
  const d = typeof json==="string" ? JSON.parse(json) : json;
  const store = createStore(); store.created=d.created||0; store.referrals=d.referrals||0;
  for(const [h,a] of d.accounts??[]){ const {lastSeenAt, ...rest}=a;
    store.accounts.set(h,{...rest,deviceIds:new Set((a.deviceIds??[]).map(x=>String(x).startsWith("h:")?x:hashDeviceId(x)))}); }
  store.adminLog=d.adminLog??[]; store.servers=d.servers??[]; store.dedicatedTokens=d.dedicatedTokens??[];
  // Migrate old per-event usage history into aggregates, then drop the history.
  store.usageTotals=d.usageTotals??null;
  if(!store.usageTotals && Array.isArray(d.usage)){ store.usageTotals={bytesIn:0,bytesOut:0,byServer:{}};
    for(const u of d.usage){ store.usageTotals.bytesIn+=u.bytesIn||0; store.usageTotals.bytesOut+=u.bytesOut||0;
      if(u.serverId) store.usageTotals.byServer[u.serverId]=(store.usageTotals.byServer[u.serverId]||0)+(u.bytesIn||0)+(u.bytesOut||0); } }
  delete store.usage;
  store.settings=d.settings??{}; store.outbox=d.outbox??[]; store.peers=d.peers??[]; store.peerRemovals=d.peerRemovals??[];
  store.securityEvents=d.securityEvents??[]; store.securityAlerts=d.securityAlerts??[]; store.lockouts=d.lockouts??{}; store.groups=d.groups??[]; store.invites=d.invites??[]; store.tickets=d.tickets??[]; store.paymentEvents=d.paymentEvents??[]; store.portForwards=d.portForwards??[]; store.pfRemovals=d.pfRemovals??[]; store.legalRequests=d.legalRequests??[]; store.persistent=true; return store;
}
// Revenue: MRR estimate from active paid plans (manual grants count, labeled estimate; no payments yet)
export function revenueStats(store, now=Date.now()){
  let mrr=0; const byPlan={};
  for(const a of store.accounts.values()){ const p=effectivePlan(a,now,store);
    if(PLANS[p]?.paid && accessState(a,now,store)==="active"){ mrr+=PLANS[p].priceUsd; byPlan[p]=(byPlan[p]??0)+1; } }
  return { ok:true, mrrEstimateUsd:mrr, arrEstimateUsd:mrr*12, payingUsers:Object.values(byPlan).reduce((x,y)=>x+y,0),
    byPlan, payments:"not-open", note:"Estimate from active paid-plan grants — no real charges until checkout opens." };
}
// CSV export (users + audit log), formula-injection safe
const csvCell=v=>{ let s=String(v??""); if(/^[=+\-@]/.test(s)) s="'"+s; return '"'+s.replace(/"/g,'""')+'"'; };
export function usersCsv(store, filter={}, now=Date.now()){
  const rows=[["id","status","access","plan","devices","deviceLimit","trialEndsAt","planExpiresAt","createdAt","lastSeenAt","note"]];
  for(const u of adminListUsers(store,filter,now).users) rows.push([u.id,u.status,u.access,u.plan,u.devices,u.deviceLimit,
    u.trialEndsAt?new Date(u.trialEndsAt).toISOString():"",u.planExpiresAt?new Date(u.planExpiresAt).toISOString():"",
    new Date(u.createdAt).toISOString(),u.lastSeenAt?new Date(u.lastSeenAt).toISOString():"",u.note]);
  return rows.map(r=>r.map(csvCell).join(",")).join("\n")+"\n";
}
export function logCsv(store){
  const rows=[["at","action","userId","detail"]];
  for(const l of store.adminLog??[]) rows.push([new Date(l.at).toISOString(),l.action,l.userId,l.detail]);
  return rows.map(r=>r.map(csvCell).join(",")).join("\n")+"\n";
}
// Task categories (v0.4.5, CyberGhost-inspired, original): streaming/gaming/
// torrenting/owner-operated server lists. Labels never guarantee unblocking;
// torrenting requires explicit p2pAllowed; owner-operated = John's own kit.
export const SERVER_CATEGORIES=["general","streaming","gaming","torrenting","owner-operated"];
export function sanitizeServerCategories(raw){
  const out=[...new Set((Array.isArray(raw)?raw:[]).filter(c=>SERVER_CATEGORIES.includes(c)))];
  return out.length?out:["general"];
}
export function serverCategories(srv){
  const cats=new Set(sanitizeServerCategories(srv?.categories));
  if(srv?.p2pAllowed)cats.add("torrenting");
  if(srv?.ownerOperated||srv?.kind==="own")cats.add("owner-operated");
  if((srv?.streamingFor??[]).length)cats.add("streaming");
  return [...cats];
}
// Token-based anonymous dedicated IP: admin issues one-time token for a
// dedicated server; redeem deletes the token record (no token-account link
// persists). Only the hash is stored; raw token shown once at creation.
export function adminCreateDedicatedToken(store,{serverId,dedicatedIp,days}={}){
  const srv=(store.servers??[]).find(x=>x.id===serverId);
  if(!srv)return{ok:false,error:"Server not found — dedicated IP needs a real server."};
  const alphabet="ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const part=()=>[...randomBytes(4)].map(b=>alphabet[b%alphabet.length]).join("");
  const token=`WKD-${part()}-${part()}-${part()}`;
  store.dedicatedTokens??=[];
  store.dedicatedTokens.push({hash:createHash("sha256").update(token).digest("hex"),serverId,dedicatedIp:/^(\d{1,3}\.){3}\d{1,3}$/.test(String(dedicatedIp||""))?dedicatedIp:null,
    days:Math.min(365,Math.max(1,Number(days)||30)),createdDay:Math.floor(Date.now()/864e5)*864e5});
  logAdmin(store,"dedicated-token-create",serverId,"");
  return{ok:true,token,serverId,note:"Shown once. Give it to the buyer; redeeming deletes this token record."};
}
export function redeemDedicatedToken(store,number,token,now=Date.now()){
  const v=verifyAccount(store,number); if(!v.ok)return v;
  if(v.access!=="active")return{ok:false,error:"Account must be active/approved to redeem."};
  const hash=createHash("sha256").update(String(token||"").trim().toUpperCase()).digest("hex");
  const idx=(store.dedicatedTokens??[]).findIndex(t=>t.hash===hash);
  if(idx<0)return{ok:false,error:"Token invalid or already redeemed."};
  const [rec]=store.dedicatedTokens.splice(idx,1); // token record deleted on redeem
  const [acctHash,acct]=findAcct(store,number);
  acct.dedicated={serverId:rec.serverId,dedicatedIp:rec.dedicatedIp,until:now+rec.days*864e5};
  acct.accessEpoch=(acct.accessEpoch??0)+1;
  return{ok:true,dedicated:acct.dedicated,note:"Token deleted. Dedicated server assigned until expiry."};
}
export function adminDedicated(store,now=Date.now()){
  const assigned=[];
  for(const [hash,acct] of store.accounts) if(acct.dedicated)
    assigned.push({userId:userIdOf(hash),...acct.dedicated,active:acct.dedicated.until>now});
  return{ok:true,unredeemedTokens:(store.dedicatedTokens??[]).length,assigned,
    note:"Token hashes only; redeemed tokens are deleted, never linked."};
}
// Server management in admin (real directory replaces sample when servers exist)
export function adminServers(store){ return { ok:true, servers: store.servers??[],
  note:(store.servers?.length?"Real directory live.":"No real servers yet — sample directory shown to clients.") }; }
export function adminServerAction(store, action, s={}){
  store.servers ??= [];
  if(action==="add"){
    const id=String(s.id||"").toLowerCase().replace(/[^a-z0-9-]/g,"").slice(0,40);
    if(!id||!s.city||!s.country) return {ok:false,error:"Server needs id, city, country."};
    if(store.servers.some(x=>x.id===id)) return {ok:false,error:"Server id exists."};
    const srv={id,city:String(s.city).slice(0,60),country:String(s.country).slice(0,60),
      kind:["datacenter","residential","local","own"].includes(s.kind)?s.kind:"datacenter",
      host:s.host?String(s.host).slice(0,120):null,port:Number(s.port)||51820,
      wgPublicKey:/^[A-Za-z0-9+/]{43}=$/.test(String(s.wgPublicKey||""))?s.wgPublicKey:null,
      dns:Array.isArray(s.dns)?s.dns.filter(d=>/^(\d{1,3}\.){3}\d{1,3}$/.test(d)).slice(0,3):null,
      tunnelSubnet:/^(\d{1,3}\.){3}0\/24$/.test(String(s.tunnelSubnet||""))?s.tunnelSubnet:"10.8.0.0/24",
      mtu:Math.min(1420,Math.max(1280,Number(s.mtu)||1420)), wanIface:/^[A-Za-z0-9_.-]{1,16}$/.test(String(s.wanIface||""))?s.wanIface:"eth0",
      categories:sanitizeServerCategories(s.categories),p2pAllowed:s.p2pAllowed===true,
      ownerOperated:s.ownerOperated===true||s.kind==="own",
      streamingFor:Array.isArray(s.streamingFor)?s.streamingFor.filter(x=>/^[A-Za-z0-9 +.-]{1,40}$/.test(String(x))).map(String).slice(0,10):[],
      enabled:s.enabled!==false,sample:false,addedAt:Date.now()};
    store.servers.push(srv); logAdmin(store,"server-add",id,srv.city); return {ok:true,server:srv};
  }
  const srv=store.servers.find(x=>x.id===s.id);
  if(!srv) return {ok:false,error:"Server not found."};
  if(action==="remove"){ store.servers=store.servers.filter(x=>x.id!==s.id); logAdmin(store,"server-remove",s.id); return {ok:true,removed:s.id}; }
  if(action==="toggle"){ srv.enabled=!srv.enabled; logAdmin(store,"server-toggle",s.id,String(srv.enabled)); return {ok:true,server:srv}; }
  return {ok:false,error:"Unknown server action."};
}
export function directoryOf(store, now = Date.now()){
  const real=(store.servers??[]).filter(s=>s.enabled)
    .map(s=>({...s,status:typeof serverStatus==="function"?serverStatus(s,now):"unknown",
      loadPct:s.health?.loadPct??null,latencyMs:s.health?.latencyMs??null,peers:s.health?.peers??null}))
    .sort((a,b)=>(a.loadPct??50)-(b.loadPct??50));
  return real.length?{ok:true,sample:false,locations:real}:{ok:true,sample:true,locations:SAMPLE_DIRECTORY,note:"Sample directory — no real servers yet."};
}
// v0.6.2: a Wicked server registers ITSELF from its own env (written by
// one-click/update from `wg show wg0`), so CONNECT can auto-provision with
// zero admin-panel typing. Idempotent upsert; invalid env = no server, honest.
export function registerEnvServer(store, env = {}){
  const host=String(env.WICKED_SERVER_HOST||"").trim();
  const wgPublicKey=String(env.WICKED_SERVER_WG_PUBLIC_KEY||"").trim();
  if(!/^[A-Za-z0-9.-]{1,120}$/.test(host) || !/^[A-Za-z0-9+/]{43}=$/.test(wgPublicKey))
    return {ok:false,error:"WICKED_SERVER_HOST / WICKED_SERVER_WG_PUBLIC_KEY not set or invalid — server not registered."};
  store.servers ??= [];
  const id=String(env.WICKED_SERVER_ID||"wicked-1").toLowerCase().replace(/[^a-z0-9-]/g,"").slice(0,40)||"wicked-1";
  const srv={id,city:String(env.WICKED_SERVER_CITY||"Wicked server").slice(0,60),
    country:String(env.WICKED_SERVER_COUNTRY||"United States").slice(0,60),kind:"own",
    host,port:Math.min(65535,Math.max(1,Number(env.WICKED_SERVER_PORT)||51820)),wgPublicKey,
    dns:["1.1.1.1","9.9.9.9"],tunnelSubnet:"10.8.0.0/24",mtu:1420,wanIface:/^[A-Za-z0-9_.-]{1,16}$/.test(String(env.WICKED_SERVER_WAN_IFACE||""))?env.WICKED_SERVER_WAN_IFACE:"eth0",
    categories:[],p2pAllowed:false,ownerOperated:true,streamingFor:[],enabled:true,sample:false,
    health:{at:Date.now(),up:true,loadPct:0,latencyMs:null,peers:(store.peers??[]).filter(x=>x.serverId===id).length}};
  const i=store.servers.findIndex(x=>x.id===id);
  // v0.8.7: a fresh peer-sync health report (real wg0 peer count) must not
  // be overwritten every 60s by the backend peer-record count — directory
  // peers would claim applied peers that may never have reached wg0.
  if(i>=0 && store.servers[i].health?.reported && Date.now()-store.servers[i].health.at < 5*60*1000)
    srv.health = store.servers[i].health;
  if(i>=0) store.servers[i]={...store.servers[i],...srv}; else store.servers.push(srv);
  return {ok:true,server:{id:srv.id,host:srv.host,port:srv.port,city:srv.city,country:srv.country}};
}
// Bandwidth usage (reported by servers/clients; honest: only what is reported)
export function recordUsage(store, ref, bytesIn, bytesOut, serverId){
  const [hash,acct]=findAcct(store,ref); if(!acct) return {ok:false,error:"User not found."};
  const rec={userId:userIdOf(hash),serverId:String(serverId||"").slice(0,40),
    bytesIn:Math.max(0,Number(bytesIn)||0),bytesOut:Math.max(0,Number(bytesOut)||0)};
  // Aggregate counters only — no per-user usage timeline is kept.
  store.usageTotals??={bytesIn:0,bytesOut:0,byServer:{}};
  store.usageTotals.bytesIn+=rec.bytesIn; store.usageTotals.bytesOut+=rec.bytesOut;
  if(rec.serverId) store.usageTotals.byServer[rec.serverId]=(store.usageTotals.byServer[rec.serverId]||0)+rec.bytesIn+rec.bytesOut;
  acct.dataUsedBytes = (acct.dataUsedBytes ?? 0) + rec.bytesIn + rec.bytesOut;
  const limit = dataLimitOf(store, acct), over = limit !== null && acct.dataUsedBytes >= limit;
  let peersRemoved = 0;
  if(over){ peersRemoved = removePeersForUser(store, rec.userId, "data-limit");
    acct.accessEpoch = (acct.accessEpoch ?? 0) + 1;
    securityAlert(store, "data-limit", `user:${rec.userId} used:${acct.dataUsedBytes} limit:${limit}`); }
  return {ok:true,recorded:rec,dataUsedBytes:acct.dataUsedBytes,dataLimitBytes:limit,overDataLimit:over,peersRemoved};
}
export function usageStats(store){
  const byUser={},byServer={...(store.usageTotals?.byServer??{})};
  let totalIn=store.usageTotals?.bytesIn??0,totalOut=store.usageTotals?.bytesOut??0;
  for(const [h,a] of store.accounts) if(a.dataUsedBytes) byUser[userIdOf(h)]=a.dataUsedBytes;
  const top=Object.entries(byUser).sort((a,b)=>b[1]-a[1]).slice(0,20).map(([userId,bytes])=>({userId,bytes}));
  return {ok:true,totalBytes:totalIn+totalOut,bytesIn:totalIn,bytesOut:totalOut,topUsers:top,byServer,
    note:"Only reported usage counts — servers must POST /admin/usage. No report = 0, not estimated."};
}
// Role-based admins: super (ADMIN_TOKEN) > operator > viewer. Viewer read-only.
export function adminRole(env, given){
  if(adminAuthorized(env.ADMIN_TOKEN,given)) return "super";
  if(adminAuthorized(env.ADMIN_OPERATOR_TOKEN,given)) return "operator";
  if(adminAuthorized(env.ADMIN_VIEWER_TOKEN,given)) return "viewer";
  return null;
}
export function roleCan(role, write){ return role==="super"||role==="operator"||(role==="viewer"&&!write); }
// Admin 2FA: TOTP (RFC6238) when ADMIN_TOTP_SECRET (base32) set; required for writes
export function totpValid(secretBase32, code, now=Date.now()){
  if(!secretBase32) return true;
  if(!/^\d{6}$/.test(String(code??""))) return false;
  const alphabet="ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"; let bits=0,val=0; const bytes=[];
  for(const c of String(secretBase32).toUpperCase().replace(/[^A-Z2-7]/g,"")){ val=(val<<5)|alphabet.indexOf(c); bits+=5;
    if(bits>=8){ bytes.push((val>>>(bits-8))&255); bits-=8; } }
  const key=Buffer.from(bytes);
  for(const drift of [-1,0,1]){ const counter=Math.floor(now/30000)+drift; const buf=Buffer.alloc(8);
    buf.writeBigUInt64BE(BigInt(counter));
    const h=createHmac("sha1",key).update(buf).digest(); const o=h[h.length-1]&15;
    const otp=((h.readUInt32BE(o)&0x7fffffff)%1000000).toString().padStart(6,"0");
    if(timingSafeEqual(Buffer.from(otp),Buffer.from(String(code)))) return true; }
  return false;
}
// Email notifications: OFF by default, queue only (SMTP wiring later, honest)
export function adminSettings(store){ return {ok:true,emailNotifications:!!store.settings?.emailNotifications,securityNotifications:!!store.settings?.securityNotifications,
  webhookNotifications:!!store.settings?.webhookNotifications,discordNotifications:!!store.settings?.discordNotifications,
  note:"All sending OFF by default. Webhook/Discord/SMTP destinations come from backend env only, never stored or shown."}; }
export function setAdminSettings(store, patch={}){
  store.settings??={};
  if("emailNotifications" in patch) store.settings.emailNotifications=!!patch.emailNotifications;
  if("securityNotifications" in patch) store.settings.securityNotifications=!!patch.securityNotifications;
  if("webhookNotifications" in patch) store.settings.webhookNotifications=!!patch.webhookNotifications;
  if("discordNotifications" in patch) store.settings.discordNotifications=!!patch.discordNotifications;
  logAdmin(store,"settings","-","emailNotifications="+store.settings.emailNotifications);
  return adminSettings(store);
}
export function queueNotification(store, kind, detail){
  const channels = [];
  const emailOn = kind === "security-alert" ? store.settings?.securityNotifications : store.settings?.emailNotifications;
  if(emailOn) channels.push("email");
  if(store.settings?.webhookNotifications) channels.push("webhook");
  if(store.settings?.discordNotifications) channels.push("discord");
  if(!channels.length) return {ok:true,queued:false,reason:"off"};
  store.outbox??=[]; store.outbox.push({at:Date.now(),kind,detail:String(detail??"").slice(0,200),channels,sent:false,attempts:0});
  return {ok:true,queued:true,channels};
}

// --- v0.2.9 access enforcement: Ed25519 signed tokens + server peer sync ---
// Real enforcement is server-side: deny/revoke bumps accessEpoch (old tokens
// die), removes the user's WireGuard peers (tunnel dies), and blocks device
// registration. Client checks are a UX gate; a tampered client still cannot
// tunnel once its peer is removed from the server.
const b64u = b => Buffer.from(b).toString("base64url");
export function accessKeys(store, env = {}){
  if (store._accessKeys) return store._accessKeys;
  let privateKey, publicKey, fromEnv = false;
  if (env.ACCESS_PRIVATE_KEY_B64) {
    try {
      privateKey = createPrivateKey({ key: Buffer.from(env.ACCESS_PRIVATE_KEY_B64, "base64"), format: "der", type: "pkcs8" });
      publicKey = createPublicKey(privateKey); fromEnv = true;
    } catch { /* invalid stored key (old one-click wrote raw bytes): ephemeral, never crash provisioning */ }
  }
  if (!privateKey) { ({ privateKey, publicKey } = generateKeyPairSync("ed25519")); }
  store._accessKeys = { privateKey, publicKey,
    publicKeyB64: publicKey.export({ format: "der", type: "spki" }).toString("base64"),
    ephemeral: !fromEnv };
  return store._accessKeys;
}
export function accessPublicKey(store, env = {}){
  const k = accessKeys(store, env);
  return { ok:true, alg:"Ed25519", publicKeyB64:k.publicKeyB64,
    note: k.ephemeral ? "Ephemeral key — set ACCESS_PRIVATE_KEY_B64 on the backend or tokens die on restart." : "Persistent signing key configured." };
}
export const ACCESS_TTL_MS = 15 * 60 * 1000, CLOCK_SKEW_MS = 60 * 1000;
export function issueAccessToken(store, number, deviceId, { env = {}, now = Date.now(), ttlMs = ACCESS_TTL_MS } = {}){
  const v = verifyAccount(store, number); if (!v.ok) return v;
  const acct = store.accounts.get(hashAccount(number));
  const acc = accessState(acct, now, store);
  if (acc !== "active") return { ok:false, error:`Access ${acc}. Contact admin.`, access:acc };
  if (overDataLimit(store, acct, now)) return { ok:false, error:"Data limit reached. Contact admin.", access:"data-limit" };
  const plan = effectivePlan(acct, now, store);
  if (plan === "none") return { ok:false, error:"No active plan. Contact admin.", access:acc };
  const reg = registerDevice(store, number, deviceId); if (!reg.ok) return reg;
  const payload = { v:1, sub:userIdOf(hashAccount(number)), plan, deviceId,
    epoch: acct.accessEpoch ?? 0, iat: now, exp: now + Math.min(ttlMs, 24*3600*1000),
    jti: randomBytes(8).toString("hex") };
  const body = b64u(JSON.stringify(payload));
  const sig = cryptoSign(null, Buffer.from("wicked-access-v1." + body), accessKeys(store, env).privateKey);
  return { ok:true, token:`v1.${body}.${b64u(sig)}`, plan, access:acc, expiresAt:payload.exp,
    publicKeyB64: accessKeys(store, env).publicKeyB64 };
}
export function verifyAccessToken(store, token, { env = {}, now = Date.now(), deviceId = null } = {}){
  const fail = error => ({ ok:false, error });
  const parts = String(token ?? "").split(".");
  if (parts.length !== 3 || parts[0] !== "v1") return fail("Malformed access token.");
  let payload; try { payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8")); }
  catch { return fail("Malformed access token."); }
  let sigOk = false;
  try { sigOk = cryptoVerify(null, Buffer.from("wicked-access-v1." + parts[1]),
    accessKeys(store, env).publicKey, Buffer.from(parts[2], "base64url")); } catch {}
  if (!sigOk) return fail("Invalid token signature.");
  if (typeof payload.exp !== "number" || typeof payload.iat !== "number") return fail("Malformed access token.");
  if (payload.iat > now + CLOCK_SKEW_MS) return fail("Token issued in the future (clock skew).");
  if (payload.exp < now - CLOCK_SKEW_MS) return fail("Access token expired — sign in again.");
  if (deviceId && payload.deviceId !== deviceId) return fail("Token is bound to another device.");
  const [, acct] = findAcct(store, payload.sub);
  if (!acct) return fail("Account no longer exists.");
  if ((acct.accessEpoch ?? 0) !== payload.epoch) return fail("Access changed by admin — sign in again.");
  const acc = accessState(acct, now, store);
  if (acc !== "active") return { ok:false, error:`Access ${acc}.`, access:acc };
  if (overDataLimit(store, acct, now)) return { ok:false, error:"Data limit reached.", access:"data-limit" };
  const plan = effectivePlan(acct, now, store);
  if (plan === "none" || plan !== payload.plan) return fail("Plan changed — sign in again.");
  if (!(acct.deviceIds ?? new Set()).has(hashDeviceId(payload.deviceId))) return fail("Device was removed by admin.");
  return { ok:true, userId:payload.sub, plan, access:acc, deviceId:payload.deviceId, expiresAt:payload.exp };
}
// Server peer registry: the tunnel-side enforcement list.
const WG_PUB = /^[A-Za-z0-9+/]{43}=$/;
export function registerServerPeer(store, ref, serverId, publicKey, now = Date.now()){
  const [hash, acct] = findAcct(store, ref);
  if (!acct) return { ok:false, error:"User not found." };
  const acc = accessState(acct, now, store);
  if (acc !== "active" || effectivePlan(acct, now, store) === "none" || overDataLimit(store, acct, now))
    return { ok:false, error:`Cannot add peer: access ${acc}, plan ${effectivePlan(acct, now, store)}${overDataLimit(store,acct,now)?", data limit reached":""}.`, access:acc };
  if (!WG_PUB.test(String(publicKey ?? ""))) return { ok:false, error:"Invalid WireGuard public key." };
  store.peers ??= [];
  const sid = String(serverId || "default").slice(0, 40), uid = userIdOf(hash);
  if (store.peers.some(p => p.serverId === sid && p.publicKey === publicKey))
    return { ok:true, duplicate:true, userId:uid, serverId:sid };
  store.peers.push({ userId:uid, serverId:sid, publicKey, addedAt:now });
  return { ok:true, userId:uid, serverId:sid };
}
export function removePeersForUser(store, userId, reason = "revoked"){
  store.peers ??= []; store.peerRemovals ??= [];
  const mine = store.peers.filter(p => p.userId === userId);
  store.peers = store.peers.filter(p => p.userId !== userId);
  releasePortForwardsForUser(store, userId, reason);
  for (const p of mine) store.peerRemovals.push({ ...p, removedAt:Date.now(), reason,
    command:`wg set wg0 peer ${p.publicKey} remove` });
  return mine.length;
}
// Server script polls this: keep = peers allowed to stay, remove = run these.
export function peerSyncPlan(store, serverId, now = Date.now()){
  const sid = String(serverId || "default");
  const keep = [], remove = [];
  for (const p of [...(store.peers ?? [])].filter(p => p.serverId === sid)) {
    const [, acct] = findAcct(store, p.userId);
    if (acct && accessState(acct, now, store) === "active" && effectivePlan(acct, now, store) !== "none" && !overDataLimit(store, acct, now)) keep.push(p.publicKey);
    else { removePeersForUser(store, p.userId, "sync-access-lost"); }
  }
  for (const r of (store.peerRemovals ?? []).filter(r => r.serverId === sid))
    remove.push({ publicKey:r.publicKey, command:r.command, reason:r.reason });
  store.peerRemovals = (store.peerRemovals ?? []).filter(r => r.serverId !== sid);
  const keepPeers = (store.peers ?? []).filter(p => p.serverId === sid && keep.includes(p.publicKey))
    .map(p => ({ publicKey:p.publicKey, allowedIps:p.tunnelIp ? p.tunnelIp + "/32" : null, userId:p.userId }));
  const pf = portForwardSyncPlan(store, sid, now);
  return { ok:true, serverId:sid, keep, keepPeers, remove, portForwards: pf.forwards, portForwardRemovals: pf.removals,
    note:"Apply remove commands on the server (wg set wg0 peer <key> remove), then save config. Denied users lose the tunnel even with a tampered client." };
}
export function adminPeers(store){
  return { ok:true, peers: store.peers ?? [], pendingRemovals: store.peerRemovals ?? [] };
}

// --- v0.3.0 security trackers & alerts ---
// Privacy: IPs and account refs are stored ONLY as salted SHA-256 prefixes.
// Account numbers are never stored. Alerts notify admin via panel feed +
// optional outbox queue (notifications toggle OFF by default).
export const SECURITY = { windowMs: 10*60*1000, threshold: 5, lockoutMs: 15*60*1000,
  deviceChurn: 4, ipVelocity: 3, maxEvents: 2000, maxAlerts: 500 };
export function hashIp(store, ip){
  store._ipSalt ??= randomBytes(16).toString("hex");
  return createHash("sha256").update(store._ipSalt + "|" + String(ip ?? "unknown")).digest("hex").slice(0,12);
}
function secInit(store){ store.securityEvents ??= []; store.securityAlerts ??= []; store.lockouts ??= {}; return store; }
export function securityAlert(store, kind, detail, now = Date.now()){
  secInit(store);
  // Dedupe: same kind+detail within window = one alert, count bumps.
  const open = store.securityAlerts.find(a => !a.acknowledged && a.kind === kind && a.detail === detail && now - a.at < SECURITY.windowMs);
  if (open) { open.count++; open.lastAt = now; return open; }
  const alert = { id: randomBytes(6).toString("hex"), at: now, lastAt: now, kind, detail: String(detail).slice(0,200), count: 1, acknowledged: false };
  store.securityAlerts.push(alert);
  if (store.securityAlerts.length > SECURITY.maxAlerts) store.securityAlerts.splice(0, store.securityAlerts.length - SECURITY.maxAlerts);
  queueNotification(store, "security-alert", `${kind}: ${alert.detail}`); // no-op unless toggle ON
  return alert;
}
// Record a failed/suspicious attempt. kind: access-denied, token-invalid,
// token-tamper, admin-login-fail, honeypot, device-churn, ip-velocity, rate-limit
export function recordSecurityEvent(store, { kind, ip = "unknown", userId = null, detail = "" } = {}, now = Date.now()){
  secInit(store);
  const ipHash = hashIp(store, ip);
  const ev = { at: now, kind: String(kind).slice(0,40), ipHash, userId: userId ? String(userId).slice(0,12) : null, detail: String(detail).slice(0,120) };
  store.securityEvents.push(ev);
  if (store.securityEvents.length > SECURITY.maxEvents) store.securityEvents.splice(0, store.securityEvents.length - SECURITY.maxEvents);
  const recent = store.securityEvents.filter(e => e.ipHash === ipHash && now - e.at < SECURITY.windowMs);
  const sameKind = recent.filter(e => e.kind === ev.kind);
  let alert = null, locked = false;
  if (ev.kind === "honeypot") alert = securityAlert(store, "honeypot", `ip:${ipHash} ${ev.detail}`, now);
  else if (ev.kind === "token-tamper") alert = securityAlert(store, "token-tamper", `ip:${ipHash} user:${ev.userId ?? "?"}`, now);
  // v0.8.7: access-denied (expired trial / no plan) and rate-limit are
  // legitimate CONNECT retries, not attacks — locking the owner out for
  // retrying a broken connect punishes the wrong person. Alert only.
  const lockable = !["access-denied", "rate-limit"].includes(ev.kind);
  if (lockable && sameKind.length >= SECURITY.threshold) {
    alert = securityAlert(store, "multiple-attempts", `${ev.kind} x${sameKind.length} ip:${ipHash}`, now);
    store.lockouts[ipHash] = now + SECURITY.lockoutMs; locked = true;
  }
  // IP velocity: one account tried from many IPs fast
  if (ev.userId) {
    const ips = new Set(store.securityEvents.filter(e => e.userId === ev.userId && now - e.at < SECURITY.windowMs).map(e => e.ipHash));
    if (ips.size >= SECURITY.ipVelocity) alert = securityAlert(store, "ip-velocity", `user:${ev.userId} ips:${ips.size}`, now);
  }
  return { ok:true, event: ev, alert, lockedOut: locked };
}
export function isLockedOut(store, ip, now = Date.now()){
  secInit(store);
  const until = store.lockouts[hashIp(store, ip)] ?? 0;
  return until > now ? { locked:true, retryAfterMs: until - now } : { locked:false };
}
export function clearLockout(store, ipHash){ secInit(store); delete store.lockouts[String(ipHash)]; return { ok:true }; }
// Device churn: many distinct devices registered/attempted for one account fast
export function checkDeviceChurn(store, userId, deviceId, ip = "unknown", now = Date.now()){
  secInit(store); store.deviceSeen ??= {};
  const rec = store.deviceSeen[userId] ??= [];
  rec.push({ at: now, deviceHash: createHash("sha256").update(String(deviceId)).digest("hex").slice(0,12) });
  store.deviceSeen[userId] = rec.filter(r => now - r.at < SECURITY.windowMs);
  const distinct = new Set(store.deviceSeen[userId].map(r => r.deviceHash)).size;
  if (distinct >= SECURITY.deviceChurn) {
    recordSecurityEvent(store, { kind:"device-churn", ip, userId, detail:`devices:${distinct}` }, now);
    return securityAlert(store, "device-churn", `user:${userId} devices:${distinct}`, now);
  }
  return null;
}
export function securityFeed(store, { unackOnly = false } = {}){
  secInit(store);
  const alerts = [...store.securityAlerts].reverse().filter(a => !unackOnly || !a.acknowledged).slice(0,100);
  const byKind = {};
  for (const e of store.securityEvents) byKind[e.kind] = (byKind[e.kind] ?? 0) + 1;
  return { ok:true, alerts, unacknowledged: store.securityAlerts.filter(a => !a.acknowledged).length,
    recentEvents: [...store.securityEvents].reverse().slice(0,100), eventsByKind: byKind,
    activeLockouts: Object.entries(store.lockouts).filter(([,u]) => u > Date.now()).map(([ipHash,until]) => ({ ipHash, until })),
    notifications: !!store.settings?.securityNotifications,
    note:"IPs/account numbers never stored — salted hash prefixes only. Notifications off by default." };
}
export function acknowledgeAlert(store, id){
  secInit(store);
  const a = store.securityAlerts.find(x => x.id === id);
  if (!a) return { ok:false, error:"Alert not found." };
  a.acknowledged = true; a.acknowledgedAt = Date.now();
  return { ok:true, alert:a };
}
export function acknowledgeAllAlerts(store){
  secInit(store); let n = 0;
  for (const a of store.securityAlerts) if (!a.acknowledged) { a.acknowledged = true; a.acknowledgedAt = Date.now(); n++; }
  return { ok:true, acknowledged:n };
}

// --- v0.3.1: alert delivery, SMTP config, metrics, groups/invites,
// data limits, OIDC admin, backup/restore ---
export function dataLimitOf(store, acct, now = Date.now()){
  if(!acct) return 0;
  if(acct.dataLimitBytes !== undefined && acct.dataLimitBytes !== null) return acct.dataLimitBytes;
  const g = groupOf(store, acct);
  if(g && g.dataLimitBytes !== undefined && g.dataLimitBytes !== null) return g.dataLimitBytes;
  return (PLANS[effectivePlan(acct, now, store)] ?? PLANS.none).dataLimitBytes ?? null;
}
export function overDataLimit(store, acct, now = Date.now()){
  const limit = dataLimitOf(store, acct, now);
  return limit !== null && (acct?.dataUsedBytes ?? 0) >= limit && limit >= 0 && effectivePlan(acct, now, store) !== "none";
}
// Alert delivery: destinations from env ONLY (never stored/shown). Toggles OFF default.
export function deliveryConfig(env = {}){
  const httpsOk = u => { try { const x = new URL(u); return x.protocol === "https:" || (x.protocol === "http:" && ["localhost","127.0.0.1"].includes(x.hostname)); } catch { return false; } };
  return { webhook: httpsOk(env.ALERT_WEBHOOK_URL || "") ? env.ALERT_WEBHOOK_URL : null,
    discord: httpsOk(env.DISCORD_WEBHOOK_URL || "") ? env.DISCORD_WEBHOOK_URL : null,
    smtp: smtpConfig(env) };
}
export function deliveryStatus(store, env = {}){
  const c = deliveryConfig(env);
  return { ok:true, toggles:{ email:!!store.settings?.emailNotifications, security:!!store.settings?.securityNotifications,
      webhook:!!store.settings?.webhookNotifications, discord:!!store.settings?.discordNotifications },
    configured:{ webhook:!!c.webhook, discord:!!c.discord, smtp:!!c.smtp },
    outboxPending:(store.outbox ?? []).filter(o => !o.sent).length,
    note:"All OFF by default. URLs/passwords live in backend env only and are never returned." };
}
export function smtpConfig(env = {}){
  if(!env.SMTP_HOST || !env.SMTP_FROM || !env.SMTP_TO) return null;
  const port = Number(env.SMTP_PORT) || 587;
  return { host:String(env.SMTP_HOST), port, secure: env.SMTP_SECURE === "true" || port === 465,
    user: env.SMTP_USER || null, pass: env.SMTP_PASS || null,
    from:String(env.SMTP_FROM), to:String(env.SMTP_TO) };
}
export function buildAlertPayload(entry, channel){
  const text = `🚨 Wicked VPN ${entry.kind}: ${entry.detail}`;
  return channel === "discord" ? { content: text.slice(0,1900) }
    : { kind:entry.kind, detail:entry.detail, at:entry.at, text };
}
// Flush queued outbox. fetchFn/smtpFn injectable for tests. Marks sent only
// when every configured+enabled channel for that entry succeeded; entries
// with no configured destination stay pending (honest, not fake-sent).
export async function deliverOutbox(store, env = {}, { fetchFn = fetch, smtpFn = null } = {}){
  const c = deliveryConfig(env); let sent = 0, failed = 0, skipped = 0;
  for(const entry of store.outbox ?? []){
    if(entry.sent) continue;
    const channels = entry.channels ?? ["email"]; let attempted = 0, okAll = true;
    for(const ch of channels){
      try {
        if(ch === "webhook" && c.webhook){ attempted++;
          const r = await fetchFn(c.webhook, { method:"POST", headers:{"content-type":"application/json"}, body:JSON.stringify(buildAlertPayload(entry,"webhook")) });
          if(!r.ok) okAll = false; }
        else if(ch === "discord" && c.discord){ attempted++;
          const r = await fetchFn(c.discord, { method:"POST", headers:{"content-type":"application/json"}, body:JSON.stringify(buildAlertPayload(entry,"discord")) });
          if(!r.ok) okAll = false; }
        else if(ch === "email" && c.smtp && smtpFn){ attempted++;
          await smtpFn(c.smtp, { subject:`Wicked VPN alert: ${entry.kind}`, text:buildAlertPayload(entry,"email").text }); }
      } catch { okAll = false; }
    }
    if(!attempted){ skipped++; continue; }
    entry.attempts = (entry.attempts ?? 0) + 1;
    if(okAll){ entry.sent = true; entry.sentAt = Date.now(); sent++; } else failed++;
  }
  return { ok:true, sent, failed, skipped, pending:(store.outbox ?? []).filter(o => !o.sent).length };
}
export function testAlert(store){
  const r = queueNotification(store, "security-alert", "test alert from admin panel");
  return { ok:true, queued:r.queued, channels:r.channels ?? [],
    note: r.queued ? "Queued — delivery flushes if destination env is configured." : "All notification toggles are OFF — nothing queued." };
}
// Prometheus metrics (text exposition). Protect scrape with admin/metrics token.
const promEsc = v => String(v).replace(/\\/g,"\\\\").replace(/"/g,'\\"').replace(/\n/g," ");
export function prometheusMetrics(store, now = Date.now()){
  const lines = []; const gauge = (name, help, value, labels = "") => {
    lines.push(`# HELP ${name} ${help}`, `# TYPE ${name} gauge`, `${name}${labels} ${value}`); };
  gauge("wicked_accounts_total","Accounts by effective plan",0); lines.pop();
  const byPlan = {}, byAccess = {}; let devices = 0;
  for(const a of store.accounts.values()){ const p = effectivePlan(a,now,store); byPlan[p]=(byPlan[p]??0)+1;
    const acc = accessState(a,now,store); byAccess[acc]=(byAccess[acc]??0)+1; devices += a.deviceIds?.size ?? 0; }
  for(const [p,n] of Object.entries(byPlan)) lines.push(`wicked_accounts_total{plan="${promEsc(p)}"} ${n}`);
  for(const [a,n] of Object.entries(byAccess)) lines.push(`wicked_accounts_access{access="${promEsc(a)}"} ${n}`);
  gauge("wicked_devices_total","Registered devices",devices);
  gauge("wicked_servers_enabled","Enabled real servers",(store.servers ?? []).filter(s=>s.enabled).length);
  gauge("wicked_peers_total","Registered WireGuard peers",(store.peers ?? []).length);
  gauge("wicked_groups_total","Groups",(store.groups ?? []).length);
  const usage = usageStats(store);
  gauge("wicked_usage_bytes_total","Reported usage bytes",usage.totalBytes);
  gauge("wicked_revenue_mrr_estimate_usd","MRR estimate (payments not open)",revenueStats(store,now).mrrEstimateUsd);
  const feed = securityFeed(store);
  gauge("wicked_security_alerts_unacknowledged","Unacknowledged security alerts",feed.unacknowledged);
  gauge("wicked_security_lockouts_active","Active lockouts",feed.activeLockouts.length);
  for(const [k,n] of Object.entries(feed.eventsByKind)) lines.push(`wicked_security_events_total{kind="${promEsc(k)}"} ${n}`);
  gauge("wicked_outbox_pending","Pending alert deliveries",(store.outbox ?? []).filter(o=>!o.sent).length);
  gauge("wicked_over_data_limit_users","Users over data limit",
    [...store.accounts.values()].filter(a=>overDataLimit(store,a,now)).length);
  return lines.join("\n") + "\n";
}
// Groups: admin-created, can grant a plan + data limit to members.
export function adminGroups(store){
  return { ok:true, groups:(store.groups ?? []).map(g => ({ ...g,
    members:[...store.accounts.values()].filter(a=>a.groupId===g.id).length })) };
}
export function adminGroupAction(store, action, g = {}){
  store.groups ??= [];
  if(action === "create"){
    const id = String(g.id || g.name || "").toLowerCase().replace(/[^a-z0-9-]/g,"").slice(0,40);
    if(!id) return { ok:false, error:"Group needs a name/id." };
    if(store.groups.some(x=>x.id===id)) return { ok:false, error:"Group exists." };
    if(g.plan && !PLANS[g.plan]) return { ok:false, error:"Unknown group plan." };
    const grp = { id, name:String(g.name || id).slice(0,60), plan:g.plan || null,
      dataLimitBytes: g.dataLimitGb === undefined || g.dataLimitGb === null ? null : Math.round(Number(g.dataLimitGb)*1e9),
      createdAt:Date.now() };
    store.groups.push(grp); logAdmin(store,"group-create",id,grp.plan||""); return { ok:true, group:grp };
  }
  const grp = store.groups.find(x=>x.id===g.id);
  if(!grp) return { ok:false, error:"Group not found." };
  if(action === "remove"){
    for(const a of store.accounts.values()) if(a.groupId===grp.id){ a.groupId=null; a.accessEpoch=(a.accessEpoch??0)+1; }
    store.groups = store.groups.filter(x=>x.id!==grp.id); logAdmin(store,"group-remove",grp.id);
    return { ok:true, removed:grp.id };
  }
  if(action === "set-plan"){ if(g.plan && !PLANS[g.plan]) return {ok:false,error:"Unknown plan."};
    grp.plan = g.plan || null;
    for(const a of store.accounts.values()) if(a.groupId===grp.id) a.accessEpoch=(a.accessEpoch??0)+1;
    logAdmin(store,"group-plan",grp.id,grp.plan||"none"); return { ok:true, group:grp }; }
  return { ok:false, error:"Unknown group action." };
}
// Invites: code shown ONCE to admin, only its hash stored. Redeem grants plan/group.
const inviteHash = code => createHash("sha256").update(String(code).trim().toUpperCase()).digest("hex");
export function adminCreateInvite(store, { plan="free", days=30, maxUses=1, groupId=null, expiresDays=30 } = {}, now=Date.now()){
  if(!PLANS[plan] || plan==="none") return { ok:false, error:"Invite plan must be free/basic/pro." };
  if(groupId && !groupOf(store,{groupId})) return { ok:false, error:"Group not found." };
  const raw = randomBytes(6).toString("hex").toUpperCase();
  const code = `WICKED-${raw.slice(0,4)}-${raw.slice(4,8)}-${raw.slice(8,12)}`;
  store.invites ??= [];
  const inv = { id:randomBytes(6).toString("hex"), codeHash:inviteHash(code), plan,
    days:Math.min(3650,Math.max(1,Number(days)||30)), maxUses:Math.min(1000,Math.max(1,Number(maxUses)||1)),
    uses:0, groupId:groupId||null, createdAt:now,
    expiresAt: expiresDays ? now + Number(expiresDays)*864e5 : null, revoked:false };
  store.invites.push(inv); logAdmin(store,"invite-create",inv.id,plan);
  return { ok:true, code, invite:{...inv, codeHash:undefined}, note:"Code shown once — only its hash is stored." };
}
export function adminInvites(store){
  return { ok:true, invites:(store.invites ?? []).map(({codeHash, ...rest})=>rest) };
}
export function adminRevokeInvite(store, id){
  const inv = (store.invites ?? []).find(i=>i.id===id);
  if(!inv) return { ok:false, error:"Invite not found." };
  inv.revoked = true; logAdmin(store,"invite-revoke",id); return { ok:true, id };
}
export function redeemInvite(store, number, code, now = Date.now()){
  const v = verifyAccount(store, number); if(!v.ok) return v;
  const inv = (store.invites ?? []).find(i => i.codeHash === inviteHash(code ?? ""));
  if(!inv || inv.revoked) return { ok:false, error:"Invalid invite code." };
  if(inv.expiresAt && inv.expiresAt <= now) return { ok:false, error:"Invite expired." };
  if(inv.uses >= inv.maxUses) return { ok:false, error:"Invite already used up." };
  const acct = store.accounts.get(hashAccount(number));
  if(acct.status === "denied" || acct.status === "suspended") return { ok:false, error:`Access ${acct.status}. Contact admin.` };
  inv.uses++; acct.status = "active"; acct.plan = inv.plan;
  acct.planExpiresAt = now + inv.days*864e5;
  if(inv.groupId) acct.groupId = inv.groupId;
  acct.accessEpoch = (acct.accessEpoch ?? 0) + 1;
  logAdmin(store,"invite-redeem",userIdOf(hashAccount(number)),inv.plan);
  return { ok:true, plan:inv.plan, days:inv.days, groupId:inv.groupId, planExpiresAt:acct.planExpiresAt };
}
// OIDC admin (optional): RS256 JWT verified against provider JWKS.
// Allowlisted emails only; super list gets super, others operator.
export function oidcConfig(env = {}){
  if(!env.OIDC_ISSUER || !env.OIDC_CLIENT_ID) return null;
  const list = v => String(v||"").split(",").map(x=>x.trim().toLowerCase()).filter(Boolean);
  return { issuer:String(env.OIDC_ISSUER).replace(/\/$/,""), audience:String(env.OIDC_CLIENT_ID),
    emails:list(env.ADMIN_OIDC_EMAILS), superEmails:list(env.ADMIN_OIDC_SUPER_EMAILS) };
}
export function verifyOidcJwt(token, { jwks, issuer, audience, emails = [], superEmails = [], now = Date.now() } = {}){
  const parts = String(token ?? "").split(".");
  if(parts.length !== 3) return { ok:false, error:"Malformed JWT." };
  let header, payload;
  try { header = JSON.parse(Buffer.from(parts[0],"base64url")); payload = JSON.parse(Buffer.from(parts[1],"base64url")); }
  catch { return { ok:false, error:"Malformed JWT." }; }
  if(header.alg !== "RS256") return { ok:false, error:"Only RS256 OIDC tokens accepted." };
  const jwk = (jwks?.keys ?? []).find(k => k.kid === header.kid);
  if(!jwk) return { ok:false, error:"Unknown OIDC signing key." };
  let sigOk = false;
  try { sigOk = cryptoVerify("sha256", Buffer.from(parts[0]+"."+parts[1]),
    createPublicKey({ key:jwk, format:"jwk" }), Buffer.from(parts[2],"base64url")); } catch {}
  if(!sigOk) return { ok:false, error:"Invalid OIDC signature." };
  if(payload.iss !== issuer) return { ok:false, error:"Wrong OIDC issuer." };
  const auds = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if(!auds.includes(audience)) return { ok:false, error:"Wrong OIDC audience." };
  if(!payload.exp || payload.exp*1000 < now - CLOCK_SKEW_MS) return { ok:false, error:"OIDC token expired." };
  const email = String(payload.email || "").toLowerCase();
  if(!email || payload.email_verified === false) return { ok:false, error:"Verified email required." };
  if(superEmails.includes(email)) return { ok:true, role:"super", email };
  if(emails.includes(email)) return { ok:true, role:"operator", email };
  return { ok:false, error:"Email not on admin allowlist." };
}
// Backup / restore (super admin only at HTTP layer). Checksum-protected.
// Contains account HASHES (never numbers), no env secrets / signing keys.
export function exportBackup(store, now = Date.now()){
  const data = JSON.parse(serializeStore(store));
  const checksum = createHash("sha256").update(JSON.stringify(data)).digest("hex");
  return { ok:true, format:"wicked-vpn-backup", version:1, createdAt:now, checksum, data,
    note:"Contains account hashes + grants. Store it like a password file. No env secrets inside." };
}
export function restoreBackup(store, backup){
  if(!backup || backup.format !== "wicked-vpn-backup" || backup.version !== 1 || !backup.data)
    return { ok:false, error:"Not a Wicked VPN backup v1." };
  const checksum = createHash("sha256").update(JSON.stringify(backup.data)).digest("hex");
  if(checksum !== backup.checksum) return { ok:false, error:"Backup checksum mismatch — file corrupted or tampered." };
  let fresh; try { fresh = deserializeStore(backup.data); } catch(e){ return { ok:false, error:"Backup data invalid: "+e.message }; }
  const keepKeys = store._accessKeys, keepSalt = store._ipSalt;
  for(const k of Object.keys(store)) delete store[k];
  Object.assign(store, fresh);
  if(keepKeys) store._accessKeys = keepKeys;
  if(keepSalt) store._ipSalt = keepSalt;
  logAdmin(store, "backup-restore", "-", `accounts:${store.accounts.size}`);
  return { ok:true, accounts:store.accounts.size, groups:(store.groups??[]).length,
    note:"Restored. Access tokens from before restore may need re-login (epoch preserved per account)." };
}

// --- v0.3.4: payment webhooks, server health/load balancing, support tickets ---
// Payments are OFF until John sets env secrets + checkout links. Webhooks are
// signature-verified before any grant; grants are idempotent per event id.
export function verifyStripeWebhook(rawBody, signatureHeader, secret, now = Date.now(), toleranceMs = 5*60*1000){
  if(!secret) return { ok:false, error:"Stripe webhook secret not configured (STRIPE_WEBHOOK_SECRET)." };
  const parts = Object.fromEntries(String(signatureHeader||"").split(",").map(p=>p.split("=").map(s=>s.trim())).filter(p=>p.length===2));
  if(!parts.t || !parts.v1) return { ok:false, error:"Missing Stripe signature." };
  if(Math.abs(now - Number(parts.t)*1000) > toleranceMs) return { ok:false, error:"Stripe signature timestamp outside tolerance." };
  const expected = createHmac("sha256", secret).update(`${parts.t}.${rawBody}`).digest("hex");
  const a=Buffer.from(expected), b=Buffer.from(parts.v1);
  if(a.length!==b.length || !timingSafeEqual(a,b)) return { ok:false, error:"Invalid Stripe signature." };
  let event; try{ event=JSON.parse(rawBody); }catch{ return { ok:false, error:"Invalid JSON." }; }
  return { ok:true, event };
}
// PayPal verification is done by PayPal's API (no local secret can verify it).
export async function verifyPayPalWebhook(event, headers, env = {}, fetchFn = fetch){
  const id = env.PAYPAL_WEBHOOK_ID, cid = env.PAYPAL_CLIENT_ID, sec = env.PAYPAL_CLIENT_SECRET;
  if(!id || !cid || !sec) return { ok:false, error:"PayPal webhook not configured (PAYPAL_WEBHOOK_ID/CLIENT_ID/CLIENT_SECRET)." };
  const base = env.PAYPAL_API_BASE || "https://api-m.paypal.com";
  try{
    const tok = await (await fetchFn(base+"/v1/oauth2/token",{method:"POST",
      headers:{authorization:"Basic "+Buffer.from(cid+":"+sec).toString("base64"),"content-type":"application/x-www-form-urlencoded"},
      body:"grant_type=client_credentials"})).json();
    if(!tok.access_token) return { ok:false, error:"PayPal auth failed." };
    const r = await (await fetchFn(base+"/v1/notifications/verify-webhook-signature",{method:"POST",
      headers:{authorization:"Bearer "+tok.access_token,"content-type":"application/json"},
      body:JSON.stringify({auth_algo:headers["paypal-auth-algo"],cert_url:headers["paypal-cert-url"],
        transmission_id:headers["paypal-transmission-id"],transmission_sig:headers["paypal-transmission-sig"],
        transmission_time:headers["paypal-transmission-time"],webhook_id:id,webhook_event:event})})).json();
    return r.verification_status==="SUCCESS" ? { ok:true, event } : { ok:false, error:"PayPal signature verification failed." };
  }catch(e){ return { ok:false, error:"PayPal verification error: "+e.message }; }
}
function paymentRef(obj){
  // Checkout must carry the admin user id (hash prefix), never the account number:
  // Stripe: client_reference_id or metadata.wicked_user_id; PayPal: custom_id "userId:plan:days"
  const meta = obj?.metadata ?? {};
  let userId = obj?.client_reference_id || meta.wicked_user_id || null;
  let plan = meta.plan || null, days = Number(meta.days)||30;
  const custom = obj?.custom_id || obj?.purchase_units?.[0]?.custom_id;
  if(custom){ const [u,p,d]=String(custom).split(":"); userId=userId||u; plan=plan||p; days=Number(d)||days; }
  return { userId, plan: ["basic","pro"].includes(plan)?plan:null, days:Math.min(3650,Math.max(1,days)) };
}
export function handlePaymentEvent(store, provider, event, now = Date.now()){
  store.paymentEvents ??= [];
  const eventId = String(event?.id || "");
  if(!eventId) return { ok:false, error:"Event has no id." };
  if(store.paymentEvents.some(e=>e.provider===provider && e.id===eventId))
    return { ok:true, duplicate:true, note:"Already processed — no double grant." };
  const type = String(event.type || event.event_type || "");
  const obj = event.data?.object ?? event.resource ?? {};
  const grantTypes = ["checkout.session.completed","invoice.paid","PAYMENT.CAPTURE.COMPLETED","BILLING.SUBSCRIPTION.ACTIVATED","BILLING.SUBSCRIPTION.RENEWED"];
  const revokeTypes = ["customer.subscription.deleted","charge.refunded","BILLING.SUBSCRIPTION.CANCELLED","BILLING.SUBSCRIPTION.SUSPENDED","PAYMENT.CAPTURE.REFUNDED","PAYMENT.CAPTURE.REVERSED"];
  const rec = { provider, id:eventId, type, at:now, result:"ignored" };
  if(!grantTypes.includes(type) && !revokeTypes.includes(type)){ store.paymentEvents.push(rec); return { ok:true, ignored:type }; }
  if(type==="checkout.session.completed" && obj.payment_status && obj.payment_status!=="paid"){
    rec.result="unpaid"; store.paymentEvents.push(rec); return { ok:true, ignored:"unpaid checkout" }; }
  const { userId, plan, days } = paymentRef(obj);
  const [hash, acct] = findAcct(store, userId);
  if(!acct){ rec.result="user-not-found"; store.paymentEvents.push(rec);
    securityAlert(store,"payment-unmatched",`${provider} ${type} user:${String(userId||"?").slice(0,12)}`,now);
    return { ok:false, error:"Payment user not found — admin alerted, no grant." }; }
  const id = userIdOf(hash);
  if(grantTypes.includes(type)){
    if(!plan){ rec.result="no-plan"; store.paymentEvents.push(rec); return { ok:false, error:"Payment has no valid plan (basic/pro) — no grant." }; }
    acct.status="active"; acct.plan=plan;
    acct.planExpiresAt = Math.max(now, acct.planExpiresAt||0) + days*864e5;
    acct.trialPlan=null; acct.trialEndsAt=null; acct.accessEpoch=(acct.accessEpoch??0)+1;
    rec.result=`granted:${plan}:${days}d`; rec.userId=id;
    logAdmin(store,"payment-grant",id,`${provider} ${plan} ${days}d`);
    queueNotification(store,"payment",`${provider} granted ${plan} to ${id}`);
  } else {
    acct.plan="none"; acct.planExpiresAt=null; acct.accessEpoch=(acct.accessEpoch??0)+1;
    removePeersForUser(store,id,"payment-revoked");
    rec.result="revoked"; rec.userId=id;
    logAdmin(store,"payment-revoke",id,`${provider} ${type}`);
    queueNotification(store,"payment",`${provider} revoked ${id}`);
  }
  store.paymentEvents.push(rec);
  if(store.paymentEvents.length>2000) store.paymentEvents.splice(0,store.paymentEvents.length-2000);
  return { ok:true, result:rec.result, userId:id };
}
export function adminPayments(store){ return { ok:true, payments:(store.paymentEvents??[]).slice(-100).reverse(),
  note:"Verified webhook events only. Empty = no payments received (checkout not open until env + links set)." }; }

// Server health: servers report load; stale/down servers are excluded from picks.
export const HEALTH_STALE_MS = 5*60*1000;
export function reportServerHealth(store, serverId, h = {}, now = Date.now()){
  const srv = (store.servers??[]).find(s=>s.id===serverId);
  if(!srv) return { ok:false, error:"Server not found." };
  const pct = v => Math.min(100, Math.max(0, Number(v)||0));
  srv.health = { at:now, reported:true, up:h.up!==false, loadPct:pct(h.loadPct), cpuPct:pct(h.cpuPct), memPct:pct(h.memPct),
    peers:Math.max(0,Number(h.peers)||0), latencyMs:Math.max(0,Number(h.latencyMs)||0) };
  if(!srv.health.up || srv.health.loadPct>=95) securityAlert(store,"server-health",`${serverId} up:${srv.health.up} load:${srv.health.loadPct}`,now);
  return { ok:true, serverId, health:srv.health, status:serverStatus(srv,now) };
}
export function serverStatus(srv, now = Date.now()){
  if(!srv?.enabled) return "disabled";
  const h = srv.health; if(!h) return "unknown";
  if(now - h.at > HEALTH_STALE_MS) return "stale";
  if(!h.up) return "down";
  if(h.loadPct>=85 || h.cpuPct>=90 || h.memPct>=90) return "degraded";
  return "healthy";
}
export function serverScore(srv, now = Date.now()){
  const st = serverStatus(srv,now);
  if(["disabled","down","stale"].includes(st)) return Infinity;
  const h = srv.health ?? { loadPct:50, peers:0, latencyMs:100 };
  return h.loadPct + Math.min(30,h.peers) + Math.min(50,(h.latencyMs||100)/4) + (st==="degraded"?40:0) + (st==="unknown"?20:0);
}
export function pickServer(store, { country, city, kind, category } = {}, now = Date.now()){
  let pool = (store.servers??[]).filter(s=>s.enabled);
  if(country) pool = pool.filter(s=>s.country.toLowerCase()===String(country).toLowerCase());
  if(city) pool = pool.filter(s=>s.city.toLowerCase()===String(city).toLowerCase());
  if(kind) pool = pool.filter(s=>s.kind===kind);
  if(category){ if(!SERVER_CATEGORIES.includes(category)) return {ok:false,error:"Unknown category."};
    pool = pool.filter(s=>serverCategories(s).includes(category)); }
  const catScore=s=>{const base=serverScore(s,now);if(base===Infinity||!category)return base;
    const h=s.health??{loadPct:50,latencyMs:100};
    return category==="gaming"?(h.latencyMs||100)*0.5+h.loadPct*0.3
      :category==="streaming"?h.loadPct*1.5+(h.latencyMs||100)*0.1
      :category==="torrenting"?h.loadPct+(s.p2pAllowed?0:1000):base;};
  const ranked = pool.map(s=>({server:s,status:serverStatus(s,now),score:catScore(s)}))
    .filter(r=>r.score!==Infinity).sort((a,b)=>a.score-b.score);
  if(!ranked.length) return { ok:false, error:category?`No healthy ${category} server available — tag a real server in Admin or pick general.`:"No healthy server available for that location.", sample:!(store.servers??[]).length };
  const best = ranked[0];
  return { ok:true, server:{...best.server,health:best.server.health??null}, status:best.status, score:Math.round(best.score),
    alternatives:ranked.slice(1,4).map(r=>({id:r.server.id,city:r.server.city,country:r.server.country,status:r.status,score:Math.round(r.score)})) };
}
export function adminHealth(store, now = Date.now()){
  return { ok:true, servers:(store.servers??[]).map(s=>({id:s.id,city:s.city,country:s.country,kind:s.kind,enabled:s.enabled,
    status:serverStatus(s,now),score:serverScore(s,now)===Infinity?null:Math.round(serverScore(s,now)),health:s.health??null})),
    note:"Servers POST /admin/server-health every minute. No report in 5 min = stale, excluded from auto-pick." };
}

// Support tickets: account-number login, admin replies/closes. No email needed.
export function createTicket(store, number, subject, message, now = Date.now()){
  const v = verifyAccount(store, number); if(!v.ok) return v;
  const subj = scrubPersonalText(subject||"").trim().slice(0,120), msg = scrubPersonalText(message||"").trim().slice(0,4000);
  if(!subj || !msg) return { ok:false, error:"Ticket needs subject and message." };
  store.tickets ??= [];
  const userId = userIdOf(hashAccount(number));
  if(store.tickets.filter(t=>t.userId===userId && t.status!=="closed").length>=5)
    return { ok:false, error:"Too many open tickets (5). Wait for a reply." };
  const ticket = { id:"T-"+randomBytes(4).toString("hex"), userId, subject:subj, status:"open", priority:"normal",
    createdAt:now, updatedAt:now, messages:[{from:"user",at:now,text:msg}] };
  store.tickets.push(ticket);
  queueNotification(store,"support-ticket",`${ticket.id} ${subj}`);
  return { ok:true, ticket };
}
export function userTickets(store, number){
  const v = verifyAccount(store, number); if(!v.ok) return v;
  const userId = userIdOf(hashAccount(number));
  return { ok:true, tickets:(store.tickets??[]).filter(t=>t.userId===userId).slice().reverse() };
}
export function replyTicket(store, number, ticketId, message, now = Date.now()){
  const v = verifyAccount(store, number); if(!v.ok) return v;
  const t = (store.tickets??[]).find(x=>x.id===ticketId);
  if(!t || t.userId!==userIdOf(hashAccount(number))) return { ok:false, error:"Ticket not found." };
  if(t.status==="closed") return { ok:false, error:"Ticket closed — open a new one." };
  const msg = scrubPersonalText(message||"").trim().slice(0,4000); if(!msg) return { ok:false, error:"Empty message." };
  t.messages.push({from:"user",at:now,text:msg}); t.status="open"; t.updatedAt=now;
  return { ok:true, ticket:t };
}
export function adminTickets(store, { status } = {}){
  let list = (store.tickets??[]).slice().reverse();
  if(status) list = list.filter(t=>t.status===status);
  return { ok:true, open:(store.tickets??[]).filter(t=>t.status==="open").length, tickets:list.slice(0,100) };
}
export function adminTicketAction(store, ticketId, action, opts = {}, now = Date.now()){
  const t = (store.tickets??[]).find(x=>x.id===ticketId);
  if(!t) return { ok:false, error:"Ticket not found." };
  if(action==="reply"){ const msg=scrubPersonalText(opts.message||"").trim().slice(0,4000); if(!msg) return {ok:false,error:"Empty reply."};
    t.messages.push({from:"admin",at:now,text:msg}); t.status="answered"; }
  else if(action==="close") t.status="closed";
  else if(action==="reopen") t.status="open";
  else if(action==="priority"){ if(!["low","normal","high","urgent"].includes(opts.priority)) return {ok:false,error:"Bad priority."}; t.priority=opts.priority; }
  else return { ok:false, error:"Unknown ticket action." };
  t.updatedAt=now; logAdmin(store,"ticket-"+action,t.id,t.userId);
  return { ok:true, ticket:t };
}
// --- v0.3.5 real VPN networking: assigned server config, tunnel IP
// allocation, port forwarding (backend allocation + server NAT rules),
// MTU auto, leak-prevention config audit. No fake success: a server
// without host + WireGuard public key cannot issue a config, and a
// port forward exists only as an allocation until the server sync
// script applies the nftables DNAT rule (state says so honestly).
export const PF_POOL = { min: 40000, max: 60999 };
export const PF_LIMITS = { free: 0, basic: 1, pro: 5 };
export const PF_LEASE_MS = 30 * 864e5;
const IPV4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;
export function validIpv4(ip){ const m = IPV4.exec(String(ip ?? "")); return !!m && m.slice(1).every(o => Number(o) <= 255); }
// WireGuard overhead: 60B IPv4 / 80B IPv6 outer. 1500-80=1420, PPPoE 1492-80=1412.
export function mtuForPath(pathMtu = 1500, ipv6Outer = true){
  const p = Number(pathMtu) || 1500;
  return Math.min(1420, Math.max(1280, p - (ipv6Outer ? 80 : 60)));
}
export function allocateTunnelIp(store, server){
  const subnet = server.tunnelSubnet || "10.8.0.0/24";
  const base = subnet.replace(/\.0\/24$/, "");
  const used = new Set((store.peers ?? []).filter(p => p.serverId === server.id && p.tunnelIp).map(p => p.tunnelIp));
  for (let host = 3; host <= 254; host++){ const ip = `${base}.${host}`; if (!used.has(ip)) return ip; }
  return null; // /24 full — honest failure, add another server/subnet
}
export function buildClientConfig({ privateKeyPlaceholder = "__WICKED_PRIVATE_KEY__", tunnelIp, dns, mtu, server }){
  return ["[Interface]",
    `PrivateKey = ${privateKeyPlaceholder}`,
    `Address = ${tunnelIp}/32`,
    `DNS = ${(dns?.length ? dns : ["1.1.1.1", "9.9.9.9"]).join(", ")}`,
    `MTU = ${mtu}`,
    "",
    "[Peer]",
    `PublicKey = ${server.wgPublicKey}`,
    `Endpoint = ${server.host}:${server.port || 51820}`,
    "AllowedIPs = 0.0.0.0/0, ::/0",
    "PersistentKeepalive = 25", ""].join("\n");
}
// Leak audit: full-tunnel v4+v6, DNS inside tunnel, no script hooks, sane MTU.
export function auditTunnelConfig(config){
  const c = String(config ?? ""); const issues = [];
  if (/^\s*(PreUp|PostUp|PreDown|PostDown|SaveConfig)\s*=/mi.test(c)) issues.push("script-hooks-present");
  if (!/AllowedIPs\s*=[^\n]*0\.0\.0\.0\/0/i.test(c)) issues.push("ipv4-not-full-tunnel");
  if (!/AllowedIPs\s*=[^\n]*::\/0/i.test(c)) issues.push("ipv6-not-full-tunnel-leak-risk");
  const dns = /^\s*DNS\s*=\s*([^\n]+)/mi.exec(c)?.[1]?.split(",").map(x => x.trim()) ?? [];
  if (!dns.length || dns.some(d => !validIpv4(d) && !/^[0-9a-fA-F:]+$/.test(d))) issues.push("dns-missing-or-not-ip-literal");
  if (!/^\s*Endpoint\s*=\s*\S+:\d+/mi.test(c)) issues.push("endpoint-missing");
  if (!/PersistentKeepalive\s*=\s*(1[0-9]|2[0-9]|3[0-5])\b/i.test(c)) issues.push("keepalive-missing-or-odd");
  const mtu = Number(/^\s*MTU\s*=\s*(\d+)/mi.exec(c)?.[1] ?? 0);
  if (mtu && (mtu < 1280 || mtu > 1420)) issues.push("mtu-out-of-range");
  if (!/^\s*Address\s*=\s*\d+\.\d+\.\d+\.\d+\/32/mi.test(c)) issues.push("tunnel-address-missing");
  return { ok: issues.length === 0, issues };
}
function pfInit(store){ store.portForwards ??= []; store.pfRemovals ??= []; return store; }
export function nftForwardCommands(f, wanIface = "eth0"){
  // Structured ints/IP only — no shell injection surface.
  const protos = f.protocol === "both" ? ["tcp", "udp"] : [f.protocol];
  const cmds = [];
  for (const proto of protos){
    cmds.push(`nft add rule inet wicked_nat prerouting iifname "${wanIface}" ${proto} dport ${f.externalPort} dnat to ${f.tunnelIp}:${f.internalPort} comment "wicked-pf-${f.id}"`);
    cmds.push(`nft add rule inet wicked_filter forward oifname "wg0" ip daddr ${f.tunnelIp} ${proto} dport ${f.internalPort} ct state new,established accept comment "wicked-pf-${f.id}"`);
  }
  return cmds;
}
export function nftRemoveCommands(f){
  return [`nft -a list ruleset | grep 'wicked-pf-${f.id}' # delete each handle: nft delete rule inet <table> <chain> handle <n>`];
}
export function allocatePortForward(store, { userId, server, tunnelIp, protocol = "udp", internalPort, plan, now = Date.now() }){
  pfInit(store);
  if (!["tcp", "udp", "both"].includes(protocol)) return { ok:false, error:"Protocol must be tcp, udp or both." };
  const ip = Number(internalPort);
  if (!Number.isInteger(ip) || ip < 1 || ip > 65535) return { ok:false, error:"Internal port must be 1-65535." };
  if (!validIpv4(tunnelIp)) return { ok:false, error:"No tunnel IP assigned — connect first." };
  const limit = PF_LIMITS[plan] ?? 0;
  if (limit === 0) return { ok:false, error:`Port forwarding needs Basic or Pro (your plan: ${plan}).`, upgrade:true };
  const mine = store.portForwards.filter(f => f.userId === userId && f.serverId === server.id && f.expiresAt > now);
  const existing = mine.find(f => f.protocol === protocol && f.internalPort === ip);
  if (existing){ existing.expiresAt = now + PF_LEASE_MS; existing.tunnelIp = tunnelIp; return { ok:true, forward:existing, renewed:true }; }
  if (mine.length >= limit) return { ok:false, error:`Port-forward limit reached (${limit} on ${plan}). Release one first.`, limit };
  const taken = new Set(store.portForwards.filter(f => f.serverId === server.id && f.expiresAt > now &&
    (f.protocol === protocol || f.protocol === "both" || protocol === "both")).map(f => f.externalPort));
  let external = null;
  const start = PF_POOL.min + (parseInt(createHash("sha256").update(userId + server.id).digest("hex").slice(0, 6), 16) % 10000);
  for (let n = 0; n <= PF_POOL.max - PF_POOL.min; n++){
    const cand = PF_POOL.min + ((start - PF_POOL.min + n) % (PF_POOL.max - PF_POOL.min + 1));
    if (!taken.has(cand)) { external = cand; break; }
  }
  if (external === null) return { ok:false, error:"Port-forward pool exhausted on this server." };
  const f = { id: randomBytes(6).toString("hex"), userId, serverId: server.id, protocol,
    externalPort: external, internalPort: ip, tunnelIp, createdAt: now, expiresAt: now + PF_LEASE_MS,
    state: "allocated-pending-server-sync" };
  store.portForwards.push(f);
  return { ok:true, forward:f, commands: nftForwardCommands(f, server.wanIface || "eth0"),
    note:"Allocated. It forwards once the server sync script applies the nftables rule (within ~1 min on a provisioned server)." };
}
export function releasePortForward(store, userId, id, reason = "released"){
  pfInit(store);
  const f = store.portForwards.find(x => x.id === id && x.userId === userId);
  if (!f) return { ok:false, error:"Port forward not found." };
  store.portForwards = store.portForwards.filter(x => x !== f);
  store.pfRemovals.push({ ...f, removedAt: Date.now(), reason });
  return { ok:true, released:f.id, externalPort:f.externalPort };
}
export function releasePortForwardsForUser(store, userId, reason = "revoked"){
  pfInit(store);
  const mine = store.portForwards.filter(f => f.userId === userId);
  store.portForwards = store.portForwards.filter(f => f.userId !== userId);
  for (const f of mine) store.pfRemovals.push({ ...f, removedAt: Date.now(), reason });
  return mine.length;
}
// Server sync: forwards to apply (with exact nft commands) + removals to delete.
export function portForwardSyncPlan(store, serverId, now = Date.now()){
  pfInit(store);
  const srv = (store.servers ?? []).find(s => s.id === serverId);
  // Expired leases die here too.
  for (const f of store.portForwards.filter(f => f.serverId === serverId && f.expiresAt <= now))
    releasePortForward(store, f.userId, f.id, "lease-expired");
  const forwards = store.portForwards.filter(f => f.serverId === serverId)
    .map(f => ({ ...f, commands: nftForwardCommands(f, srv?.wanIface || "eth0") }));
  for (const f of store.portForwards.filter(f => f.serverId === serverId)) f.state = "applied-by-sync";
  const removals = store.pfRemovals.filter(f => f.serverId === serverId)
    .map(f => ({ id:f.id, externalPort:f.externalPort, protocol:f.protocol, reason:f.reason, commands: nftRemoveCommands(f) }));
  store.pfRemovals = store.pfRemovals.filter(f => f.serverId !== serverId);
  return { ok:true, serverId, forwards, removals };
}
export function adminPortForwards(store, now = Date.now()){
  pfInit(store);
  return { ok:true, forwards: store.portForwards.filter(f => f.expiresAt > now), pendingRemovals: store.pfRemovals.length };
}
// One-click connect: verify access -> pick/provision-check server ->
// allocate tunnel IP + register peer -> return ready client config.
// Client generates its keypair locally; only the public key reaches us.
export function requestConnection(store, number, deviceId, opts = {}){
  const { serverId, country, city, kind, category, clientPublicKey, pathMtu, portForward, env = {}, now = Date.now() } = opts;
  const v = verifyAccount(store, number); if (!v.ok) return v;
  const acct = store.accounts.get(hashAccount(number));
  const acc = accessState(acct, now, store);
  if (acc !== "active") return { ok:false, error:`Access ${acc}. Contact admin.`, access:acc };
  const plan = effectivePlan(acct, now, store);
  if (plan === "none") return { ok:false, error:"No active plan. Contact admin.", access:acc };
  if (overDataLimit(store, acct, now)) return { ok:false, error:"Data limit reached. Contact admin.", access:"data-limit" };
  if (!WG_PUB.test(String(clientPublicKey ?? ""))) return { ok:false, error:"Client WireGuard public key required (generate it in the app; never send the private key)." };
  const reg = registerDevice(store, number, deviceId); if (!reg.ok) return reg;
  let server;
  if (serverId){
    server = (store.servers ?? []).find(s => s.id === serverId && s.enabled);
    if (!server) return { ok:false, error:"Server not found or disabled." };
    const st = serverStatus(server, now);
    if (st === "down" || st === "stale") return { ok:false, error:`Server is ${st} — pick another location.`, status:st };
  } else {
    const pick = pickServer(store, { country, city, kind, category }, now);
    if (!pick.ok) return { ok:false, error: pick.error + " No real server yet — use your home server config until John provisions one.", sample: pick.sample };
    server = pick.server;
  }
  if (!server.host || !server.wgPublicKey)
    return { ok:false, error:`Server ${server.id} is not provisioned (missing host/WireGuard public key in admin). No config issued — nothing faked.`, provisioned:false };
  const uid = userIdOf(hashAccount(number));
  store.peers ??= [];
  let peer = store.peers.find(p => p.serverId === server.id && p.publicKey === clientPublicKey)
    // Re-provision from same account+device replaces its old peer (new
    // keypair every CONNECT must not exhaust the /24 or strand routes).
    || store.peers.find(p => p.serverId === server.id && p.userId === uid && p.deviceHash === hashDeviceId(deviceId));
  if (peer && peer.publicKey !== clientPublicKey){
    // v0.8.7 multi-user: queue the replaced key for removal on wg0.
    // Leaving it applied strands the tunnel IP on a dead key and lets
    // stale peers pile up; the new key must own the /32 alone.
    store.peerRemovals ??= [];
    store.peerRemovals.push({ userId:uid, serverId:server.id, publicKey:peer.publicKey,
      removedAt:now, reason:"key-rotated",
      command:`wg set wg0 peer ${peer.publicKey} remove` });
  }
  if (peer) peer.publicKey = clientPublicKey;
  if (!peer){
    const tunnelIp = allocateTunnelIp(store, server);
    if (!tunnelIp) return { ok:false, error:"Server tunnel subnet full — pick another location." };
    peer = { userId:uid, serverId:server.id, publicKey:clientPublicKey, tunnelIp, deviceHash:hashDeviceId(deviceId), addedAt:Math.floor(now/864e5)*864e5 };
    store.peers.push(peer);
  } else { peer.userId = uid; peer.deviceHash = hashDeviceId(deviceId); delete peer.deviceId; peer.tunnelIp ??= allocateTunnelIp(store, server); if (!peer.tunnelIp) return { ok:false, error:"Server tunnel subnet full." }; }
  const mtu = Math.min(server.mtu || 1420, mtuForPath(pathMtu || 1500));
  const config = buildClientConfig({ tunnelIp: peer.tunnelIp, dns: server.dns, mtu, server });
  const audit = auditTunnelConfig(config);
  if (!audit.ok) return { ok:false, error:"Generated config failed leak audit: " + audit.issues.join(", ") };
  const token = issueAccessToken(store, number, deviceId, { env, now });
  let pf = null;
  if (portForward) pf = allocatePortForward(store, { userId:uid, server, tunnelIp:peer.tunnelIp,
    protocol: portForward.protocol || "udp", internalPort: portForward.internalPort, plan, now });
  return { ok:true, server:{ id:server.id, city:server.city, country:server.country, kind:server.kind,
      endpoint:`${server.host}:${server.port || 51820}`, status:serverStatus(server, now) },
    tunnelIp: peer.tunnelIp, mtu, dns: server.dns?.length ? server.dns : ["1.1.1.1", "9.9.9.9"],
    config, audit, plan, accessToken: token.ok ? token.token : null,
    serverPeerCommand: `wg set wg0 peer ${clientPublicKey} allowed-ips ${peer.tunnelIp}/32`,
    portForward: pf,
    note:"Private key never leaves the PC: the service fills __WICKED_PRIVATE_KEY__ locally. Server applies your peer on its 10-second sync." };
}
export function userPortForward(store, number, opts = {}){
  const { serverId, protocol, internalPort, now = Date.now() } = opts;
  const v = verifyAccount(store, number); if (!v.ok) return v;
  const uid = userIdOf(hashAccount(number));
  const peer = (store.peers ?? []).find(p => p.userId === uid && (!serverId || p.serverId === serverId) && p.tunnelIp);
  if (!peer) return { ok:false, error:"Connect first — port forwarding needs your assigned tunnel IP." };
  const server = (store.servers ?? []).find(s => s.id === peer.serverId);
  if (!server) return { ok:false, error:"Your server is gone — reconnect to another location." };
  const acct = store.accounts.get(hashAccount(number));
  if (accessState(acct, now, store) !== "active") return { ok:false, error:"Access not active." };
  return allocatePortForward(store, { userId:uid, server, tunnelIp:peer.tunnelIp, protocol, internalPort,
    plan: effectivePlan(acct, now, store), now });
}

// --- v0.4.1 Mullvad-style no-data pack: transparency + warrant canary ---
// The defense is architectural: activity data is not collected, so there is
// nothing to hand over. Docs: docs/legal/TRANSPARENCY.md, LAW_ENFORCEMENT.md.
export const DATA_INVENTORY = [
  { data:"Account number", stored:"SHA-256 hash only; number itself never stored", purpose:"login + entitlement", retention:"until account deleted" },
  { data:"Plan / trial / expiry / status", stored:"yes", purpose:"access enforcement", retention:"until account deleted" },
  { data:"Device ids", stored:"salted-style SHA-256 hash prefix only", purpose:"device limit", retention:"until device removed/account deleted" },
  { data:"WireGuard public key + tunnel IP", stored:"yes, per active peer", purpose:"routing the tunnel", retention:"until peer revoked/removed" },
  { data:"Traffic content / destinations / DNS queries", stored:"never", purpose:"—", retention:"never collected" },
  { data:"Source IP addresses", stored:"never raw; salted hash prefix in security events only", purpose:"abuse lockout", retention:`${RETENTION.securityEventsDays} days` },
  { data:"Connection timestamps / last seen", stored:"never (removed v0.4.1)", purpose:"—", retention:"never collected" },
  { data:"Bandwidth", stored:"aggregate counters + per-account total for data caps; no timeline", purpose:"data-limit enforcement", retention:"until reset/account deleted" },
  { data:"Payment identity (card/PayPal)", stored:"never here; processor holds it under its policy", purpose:"checkout", retention:"processor + tax law" },
  { data:"Payment event id + plan granted", stored:"yes", purpose:"idempotency + accounting", retention:`${RETENTION.paymentEventDays} days` },
  { data:"Support tickets", stored:"account-hash id + scrubbed text (emails/numbers redacted)", purpose:"support", retention:`closed + ${RETENTION.closedTicketsDays} days` },
  { data:"Admin notes / audit log", stored:"scrubbed note; action log with hash-prefix ids", purpose:"operations/abuse", retention:`${RETENTION.adminLogDays} days (log)` },
  { data:"Name / email / phone / address", stored:"no field exists; rejected if sent", purpose:"—", retention:"never collected" },
];
export function transparencyReport(store, now = Date.now()){
  pruneStore(store, now);
  return { ok:true, generatedAt:new Date(now).toISOString(), version:"0.8.10",
    claim:"No activity logs: no traffic, destinations, DNS queries, source IPs, or connection timestamps are collected. This is a design statement, not yet an independent audit.",
    audited:false, ramOnlyServers:"required for production servers (server/ram-only/check.sh); no production server exists yet",
    accounts:store.accounts.size, legalRequestsReceived:store.legalRequests?.length ?? 0,
    dataInventory:DATA_INVENTORY, retention:RETENTION,
    anonymousPayments:["cash by mail (planned)","Monero (planned)","vouchers (planned)","card/PayPal via processor (identity held by processor, not linked to activity)"],
    note:"Counts only. A request about a specific account can only ever return the inventory rows marked stored — activity rows do not exist." };
}
export function warrantCanary(env = {}, now = Date.now()){
  const statement = env.CANARY_STATEMENT || null, updated = env.CANARY_UPDATED || null;
  const updatedMs = updated ? Date.parse(updated) : NaN;
  const ageDays = Number.isFinite(updatedMs) ? Math.floor((now-updatedMs)/864e5) : null;
  const fresh = ageDays !== null && ageDays >= 0 && ageDays <= 45;
  return { ok:true, published:!!statement, fresh, updated, ageDays,
    statement: statement || "NOT PUBLISHED YET — operator must set CANARY_STATEMENT + CANARY_UPDATED and refresh at least every 45 days. An absent/stale canary must be treated as no assurance.",
    template:"As of [date], Wicked VPN has not received any secret court order, gag order, or demand to log user activity, and has not installed any backdoor. [Operator: sign + date this statement; refresh monthly.]",
    note:"A canary is a signal, not legal protection. The protection is not collecting the data. Lawyer review required before relying on this." };
}
export function recordLegalRequest(store, { kind = "request", outcome = "no-data" } = {}, now = Date.now()){
  // Count + coarse kind only. Never store target account/IP/name from a request.
  store.legalRequests ??= [];
  const rec = { at: Math.floor(now/864e5)*864e5, kind:String(kind).slice(0,40), outcome:String(outcome).slice(0,40) };
  store.legalRequests.push(rec); logAdmin(store,"legal-request","-",rec.kind+":"+rec.outcome);
  return { ok:true, total:store.legalRequests.length, record:rec };
}

// --- v0.7.2 round-3: real server load for speed panel ---
// snap comes from node:os + /proc/net/dev in index.mjs; pure + testable.
export function serverLoad(store, snap = {}, now = Date.now()){
  const cpus = Math.max(1, Number(snap.cpus) || 1);
  const load1 = Math.max(0, Number(snap.load1) || 0);
  const loadPct = Math.min(100, Math.round(load1 / cpus * 100));
  const memTotal = Number(snap.memTotal) || 0, memFree = Number(snap.memFree) || 0;
  const memPct = memTotal > 0 ? Math.round((1 - memFree / memTotal) * 100) : null;
  return { ok:true, at:now, loadPct, load1:Math.round(load1*100)/100, cpus,
    memPct, uptimeSec:Math.max(0, Math.round(Number(snap.uptimeSec)||0)),
    peers:(store.peers??[]).length,
    netRxBytes:Number(snap.netRxBytes)||null, netTxBytes:Number(snap.netTxBytes)||null };
}
export function parseProcNetDev(text){
  // Sum non-loopback interfaces from /proc/net/dev.
  let rx=0, tx=0, found=false;
  for(const line of String(text||"").split("\n")){
    const m=line.match(/^\s*([^:\s]+):\s*(.*)$/); if(!m || m[1]==="lo") continue;
    const f=m[2].trim().split(/\s+/).map(Number);
    if(f.length>=9 && Number.isFinite(f[0]) && Number.isFinite(f[8])){ rx+=f[0]; tx+=f[8]; found=true; }
  }
  return found ? { netRxBytes:rx, netTxBytes:tx } : { netRxBytes:null, netTxBytes:null };
}
