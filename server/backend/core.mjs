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
  return { ok: true, service: "wicked-vpn-backend", version: "0.2.5",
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
