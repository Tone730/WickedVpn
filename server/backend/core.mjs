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
  store.accounts.set(hashAccount(number), { createdAt: Date.now(), plan: "none", devices: 0 });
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
      return { ok: true, plan: acct.plan, devices: acct.devices,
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
  return { ok: true, service: "wicked-vpn-backend", version: "0.2.6",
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
