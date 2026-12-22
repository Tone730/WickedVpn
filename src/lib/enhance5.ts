// v0.2.7: kill-switch proof harness, split-tunnel enforcement plan,
// DAITA-like padding, PQ PSK rotation, audit/RAM-only prep, anon payments.
// Honest: plans/harnesses only — enforcement stays gated until Windows-proven.
export const KS_HARNESS_STEPS = [
  { id: "baseline", label: "Baseline: tunnel up, public IP = server IP", expect: "ip-changed" },
  { id: "kill-tunnel", label: "Force-kill tunnel adapter/process", expect: "no-traffic" },
  { id: "dns", label: "DNS query during outage", expect: "no-dns-leak" },
  { id: "ipv6", label: "IPv6 fetch during outage", expect: "no-ipv6-leak" },
  { id: "reboot", label: "Reboot with kill switch armed, before login", expect: "blocked-at-boot" },
  { id: "lan", label: "LAN printer/NAS still reachable if LAN access on", expect: "lan-ok" },
  { id: "recover", label: "Reconnect restores traffic only via tunnel", expect: "ip-changed" },
] as const;
export type KsResult = "pass" | "fail" | "untested";
export function ksVerdict(results: Record<string, KsResult>, gated: boolean) {
  const vals = KS_HARNESS_STEPS.map(s => results[s.id] ?? "untested");
  if (gated) return { verdict: "GATED — cannot pass until WFP kill switch is ungated and proven on Windows", passed: vals.filter(v => v === "pass").length, total: vals.length };
  if (vals.some(v => v === "fail")) return { verdict: "FAIL — do not ship / do not cancel paid VPN", passed: vals.filter(v => v === "pass").length, total: vals.length };
  if (vals.every(v => v === "pass")) return { verdict: "PASS — proof harness complete", passed: vals.length, total: vals.length };
  return { verdict: "INCOMPLETE — untested steps remain", passed: vals.filter(v => v === "pass").length, total: vals.length };
}
export function ksProofExport(results: Record<string, KsResult>, gated: boolean, at = new Date().toISOString()) {
  return JSON.stringify({ app: "WickedVpn", harness: "kill-switch-proof", version: "0.2.7", at, gated, steps: KS_HARNESS_STEPS.map(s => ({ id: s.id, expect: s.expect, result: results[s.id] ?? "untested" })), ...ksVerdict(results, gated) }, null, 2);
}
// Split-tunnel enforcement plan (WFP app-id filters). Design/code, gated.
export type SplitMode = "off" | "include" | "exclude";
export function sanitizeExePath(p: string): string | null {
  const s = String(p || "").trim();
  if (!/^[a-zA-Z]:\\[^<>:"|?*]+\.exe$/i.test(s) || s.includes("..")) return null;
  return s;
}
export function splitTunnelPlan(mode: SplitMode, apps: string[]) {
  const clean = [...new Set(apps.map(sanitizeExePath).filter(Boolean) as string[])].slice(0, 100);
  if (mode === "off" || !clean.length) return { mode, filters: [] as any[], note: "Split tunnel off or no valid .exe paths — all traffic follows the tunnel." };
  // include: listed apps via tunnel, rest direct. exclude: listed direct, rest via tunnel.
  const filters = clean.map(app => ({ app, action: mode === "include" ? "permit-via-tunnel-luid" : "permit-direct", weight: 900, layer: "ALE_AUTH_CONNECT_V4+V6", condition: "ALE_APP_ID" }));
  filters.push({ app: "*", action: mode === "include" ? "permit-direct" : "block-except-tunnel-luid", weight: 800, layer: "ALE_AUTH_CONNECT_V4+V6", condition: "default" });
  return { mode, filters, note: "Plan only: Wicked Core must install these WFP filters transactionally and verify read-back before claiming enforcement. Gated until Windows-proven." };
}
// DAITA-like padding (inspired by Mullvad DAITA / Maybenot): size buckets + chaff.
export const DAITA_PROFILES = {
  off: { buckets: [] as number[], chaffPerSec: 0, note: "No padding — fastest, traffic shape visible." },
  light: { buckets: [256, 512, 1024, 1400], chaffPerSec: 2, note: "Pad to buckets, light chaff. Small overhead." },
  strong: { buckets: [1400], chaffPerSec: 20, note: "Constant-size packets + steady chaff. Best shape hiding, most overhead/battery." },
} as const;
export type DaitaProfile = keyof typeof DAITA_PROFILES;
export function padSize(size: number, profile: DaitaProfile): number {
  const b = DAITA_PROFILES[profile].buckets; if (!b.length) return size;
  return b.find(x => x >= size) ?? Math.ceil(size / 1400) * 1400;
}
export function daitaOverhead(avgPacket: number, packetsPerSec: number, profile: DaitaProfile) {
  const p = DAITA_PROFILES[profile]; const padded = padSize(avgPacket, profile);
  const dataBps = padded * packetsPerSec * 8, chaffBps = (p.buckets[p.buckets.length - 1] || 0) * p.chaffPerSec * 8;
  return { paddedPacket: padded, overheadPct: avgPacket ? Math.round(((padded - avgPacket) / avgPacket) * 100) : 0, totalMbps: +(((dataBps + chaffBps) / 1e6)).toFixed(2), note: p.note + " Needs server-side Maybenot-style support; client-only padding is partial." };
}
// Post-quantum PSK rotation (Mullvad-style ML-KEM exchange -> WG PresharedKey).
export function pskRotation(lastRotatedISO: string | null, intervalHours = 24, now = Date.now()) {
  const last = lastRotatedISO ? Date.parse(lastRotatedISO) : NaN;
  if (!Number.isFinite(last)) return { due: true, hoursLeft: 0, note: "No PQ PSK yet — generate one." };
  const hoursLeft = Math.max(0, intervalHours - (now - last) / 3.6e6);
  return { due: hoursLeft === 0, hoursLeft: +hoursLeft.toFixed(1), note: "Rotate PSK via ML-KEM key exchange with the server, then re-apply config. Stock WireGuard has no PQ handshake — PSK is the quantum-resistant layer." };
}
export function pskConfigSnippet(pskBase64: string): string | null {
  if (!/^[A-Za-z0-9+/]{43}=$/.test(pskBase64)) return null;
  return `[Peer]\nPresharedKey = ${pskBase64}\n# PQ PSK — rotate at least every 24h; never reuse across devices`;
}
// Audit prep + RAM-only server readiness scoring.
export const AUDIT_ITEMS = ["Threat model published","No-logs architecture doc","Reproducible builds","Dependency SBOM","Signed releases","Pen-test scope","Bug bounty / disclosure policy","Kill-switch proof harness passed","Leak tests in CI","Privacy policy lawyer-reviewed"] as const;
export const RAMONLY_ITEMS = ["Boot from signed read-only image","tmpfs only, no swap","No persistent logs (journal volatile)","Keys generated in RAM per boot","Auto-reboot on config change","Disk encryption irrelevant — no disk writes","Remote attestation / boot log published"] as const;
export function readinessScore(items: readonly string[], done: string[]) {
  const d = items.filter(i => done.includes(i)).length;
  return { done: d, total: items.length, pct: Math.round((d / items.length) * 100), ready: d === items.length };
}
// Anonymous payment options research (honest tradeoffs).
export const ANON_PAYMENTS = [
  { method: "Cash by mail", anonymity: "Highest (Mullvad-style account number only)", tradeoff: "Slow, manual, loss/theft risk, needs PO box" },
  { method: "Monero (XMR)", anonymity: "High", tradeoff: "Volatility, exchange off-ramp, processor availability" },
  { method: "Bitcoin (BTC)", anonymity: "Pseudonymous — chain is public", tradeoff: "Easy processors, weak privacy without care" },
  { method: "Gift cards / vouchers", anonymity: "Medium", tradeoff: "Reseller fees, fraud/chargeback of source card" },
  { method: "Card / PayPal / Stripe", anonymity: "None — identity linked", tradeoff: "Easiest, best conversion; keep separate from account number" },
] as const;
export const PWA_NOTE = "Mobile companion PWA: installable from browser, generates/imports WireGuard configs and QR for the official WireGuard app. It cannot create a VPN tunnel by itself — iOS/Android require a native NetworkExtension/VpnService app for that.";
const S5 = { title: ["Proof & privacy pack", "Paquete de prueba y privacidad"], ks: ["Kill-switch proof harness", "Prueba del kill switch"], split: ["Split-tunnel enforcement plan", "Plan de túnel dividido"], daita: ["DAITA-like padding", "Relleno tipo DAITA"], pq: ["Post-quantum PSK rotation", "Rotación PSK poscuántica"], audit: ["Audit & RAM-only readiness", "Auditoría y RAM-only"], anon: ["Anonymous payments research", "Pagos anónimos"] } as const;
export function t5(lang: "en" | "es", k: keyof typeof S5) { return S5[k][lang === "es" ? 1 : 0]; }
export const S5_KEYS = Object.keys(S5) as (keyof typeof S5)[];
