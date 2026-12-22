// Wicked VPN account backend core — pure logic, zero dependencies.
// Anonymous accounts only: no email, no name. The account number is the
// credential (Mullvad-style); only its SHA-256 hash is stored server-side.
// In-memory store for beta/free hosting — data resets on restart until a
// real database is attached. Never log account numbers.
import { createHash, randomInt, timingSafeEqual } from "node:crypto";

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

export function createAccount(store, rand) {
  let number = generateAccountNumber(rand);
  while (store.accounts.has(hashAccount(number))) number = generateAccountNumber(rand);
  store.accounts.set(hashAccount(number), { createdAt: Date.now(), plan: "none", devices: 0, status: "pending", planExpiresAt: null, trialPlan: null, trialEndsAt: null, note: "", lastSeenAt: null });
  store.created++;
  return { accountNumber: formatAccount(number),
    note: "Save this number — it is your only login. It cannot be recovered." };
}
export function verifyAccount(store, number) {
  if (!validAccountNumber(number)) return { ok: false, error: "Account number must be 16 digits." };
  const hash = hashAccount(number);
  for (const key of store.accounts.keys()) {
    const a = Buffer.from(key), b = Buffer.from(hash);
    if (a.length === b.length && timingSafeEqual(a, b)) {
      const acct = store.accounts.get(key);
      acct.lastSeenAt = Date.now(); return { ok: true, plan: effectivePlan(acct), basePlan: acct.plan, status: acct.status ?? "active", access: accessState(acct), trialEndsAt: acct.trialEndsAt ?? null, planExpiresAt: acct.planExpiresAt ?? null, devices: acct.devices,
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
  return { ok: true, service: "wicked-vpn-backend", version: "0.2.7",
    accounts: store.accounts.size, directorySample: true,
    payments: "not-open", storage: "in-memory (resets on restart)" };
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
  none:  { id:"none",  priceUsd:0, devices:1,  paid:false },
  free:  { id:"free",  priceUsd:0, devices:1,  paid:false },
  basic: { id:"basic", priceUsd:3, devices:5,  paid:true },
  pro:   { id:"pro",   priceUsd:5, devices:10, paid:true },
};
export function planOf(acct){ return PLANS[acct?.plan] ?? PLANS.none; }
export function registerDevice(store, number, deviceId){
  const v = verifyAccount(store, number); if(!v.ok) return v;
  if(!/^[A-Za-z0-9_-]{8,64}$/.test(String(deviceId??""))) return {ok:false,error:"Invalid device id."};
  const acct = store.accounts.get(hashAccount(number));
  const acc = accessState(acct); if (acc === "denied" || acc === "suspended" || acc === "expired") return { ok:false, error:`Access ${acc}. Contact admin.`, access: acc };
  acct.deviceIds ??= new Set();
  if(!acct.deviceIds.has(deviceId) && acct.deviceIds.size >= planOf(acct).devices)
    return {ok:false,error:`Device limit reached (${planOf(acct).devices} on ${planOf(acct).id}). Remove a device or upgrade.`,limit:planOf(acct).devices};
  acct.deviceIds.add(deviceId); acct.devices = acct.deviceIds.size;
  return {ok:true,devices:acct.devices,limit:planOf(acct).devices,plan:planOf(acct).id};
}
export function removeDevice(store, number, deviceId){
  const v = verifyAccount(store, number); if(!v.ok) return v;
  const acct = store.accounts.get(hashAccount(number));
  acct.deviceIds?.delete(deviceId); acct.devices = acct.deviceIds?.size ?? 0;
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
export function adminStats(store){
  const byPlan={}; let devices=0;
  for(const a of store.accounts.values()){ byPlan[a.plan]=(byPlan[a.plan]??0)+1; devices+=a.deviceIds?.size??0; }
  return {ok:true,accounts:store.accounts.size,created:store.created,byPlan,devices,
    referrals:store.referrals??0,payments:"not-open",storage:"in-memory (resets on restart)"};
}
export function adminSetPlan(store, number, plan){
  if(!PLANS[plan] || plan==="none") return {ok:false,error:"Unknown plan."};
  const v=verifyAccount(store,number); if(!v.ok) return v;
  store.accounts.get(hashAccount(number)).plan=plan;
  return {ok:true,plan,note:"Manual grant (admin). Real billing via Stripe/PayPal webhooks when payments open."};
}

// --- Full admin panel v0.2.7: users, approve/deny, free grants, plans, trials ---
export const STATUSES = ["pending","active","denied","suspended"];
export function userIdOf(hash){ return String(hash).slice(0,12); }
export function effectivePlan(acct, now = Date.now()){
  if(!acct) return "none";
  if(acct.trialPlan && acct.trialEndsAt && acct.trialEndsAt > now) return acct.trialPlan;
  if(acct.planExpiresAt && acct.planExpiresAt <= now) return "none";
  return acct.plan ?? "none";
}
export function accessState(acct, now = Date.now()){
  if(!acct) return "denied";
  if(acct.status === "denied") return "denied";
  if(acct.status === "suspended") return "suspended";
  if(acct.planExpiresAt && acct.planExpiresAt <= now && !(acct.trialEndsAt > now)) return "expired";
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
    id: userIdOf(h), status: a.status ?? "active", access: accessState(a,now),
    plan: effectivePlan(a,now), basePlan: a.plan, trialPlan: a.trialPlan ?? null,
    trialEndsAt: a.trialEndsAt ?? null, planExpiresAt: a.planExpiresAt ?? null,
    devices: a.deviceIds?.size ?? a.devices ?? 0, deviceLimit: (PLANS[effectivePlan(a,now)] ?? PLANS.none).devices,
    createdAt: a.createdAt, lastSeenAt: a.lastSeenAt ?? null, note: a.note ?? "", referredBy: a.referredBy ?? null }));
  if(status) users = users.filter(u => u.status === status || u.access === status);
  if(plan) users = users.filter(u => u.plan === plan);
  if(q) users = users.filter(u => u.id.includes(String(q).toLowerCase()) || u.note.toLowerCase().includes(String(q).toLowerCase()));
  users.sort((x,y) => y.createdAt - x.createdAt);
  return { ok:true, count: users.length, users,
    note:"Account numbers are never shown — only hash-prefix ids. Storage in-memory until DB attached." };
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
    case "grant-free": acct.status = "active"; acct.plan = "free"; acct.planExpiresAt = until; break;
    case "set-plan": {
      if(!PLANS[opts.plan]) return { ok:false, error:"Unknown plan (free/basic/pro/none)." };
      acct.plan = opts.plan; acct.planExpiresAt = opts.plan === "none" ? null : until;
      if(opts.plan !== "none") acct.status = "active"; break; }
    case "start-trial": {
      const plan = opts.plan || "pro"; if(!PLANS[plan] || plan === "none") return { ok:false, error:"Unknown trial plan." };
      acct.trialPlan = plan; acct.trialEndsAt = now + (days || 7)*864e5; acct.status = "active"; break; }
    case "end-trial": acct.trialPlan = null; acct.trialEndsAt = null; break;
    case "extend": { const base = Math.max(now, acct.planExpiresAt || 0); acct.planExpiresAt = base + (days || 30)*864e5; acct.status = "active"; break; }
    case "revoke": acct.plan = "none"; acct.planExpiresAt = null; acct.trialPlan = null; acct.trialEndsAt = null; acct.status = "denied"; break;
    case "set-note": acct.note = String(opts.note ?? "").slice(0,200); break;
    case "remove-devices": acct.deviceIds?.clear(); acct.devices = 0; break;
    case "delete": store.accounts.delete(hash); logAdmin(store, action, id); return { ok:true, action, userId:id, deleted:true };
    default: return { ok:false, error:`Unknown action: ${action}` };
  }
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
