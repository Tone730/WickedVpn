// v0.2.4 enhancements: pure, testable helpers. Honesty rules: simulated
// load is labeled simulated, payment/account features have no live backend
// yet, AmneziaWG parameters need an AmneziaWG client+server (stock
// WireGuard does not understand them).
import type { Lang } from "./enhance2";

// --- Map view: equirectangular projection of sample locations ---
export const LOCATION_COORDS: Record<string, { lat: number; lon: number }> = {
  "us-nyc-dc": { lat: 40.71, lon: -74.01 }, "us-mia-dc": { lat: 25.76, lon: -80.19 },
  "us-lax-dc": { lat: 34.05, lon: -118.24 }, "ca-tor-dc": { lat: 43.65, lon: -79.38 },
  "gb-lon-dc": { lat: 51.51, lon: -0.13 }, "de-fra-dc": { lat: 50.11, lon: 8.68 },
  "nl-ams-dc": { lat: 52.37, lon: 4.9 }, "jp-tyo-dc": { lat: 35.68, lon: 139.69 },
  "sg-sin-dc": { lat: 1.35, lon: 103.82 }, "us-nyc-res": { lat: 40.9, lon: -73.8 },
  "gb-lon-res": { lat: 51.7, lon: -0.3 }, "local-lan": { lat: 39.0, lon: -98.0 },
};
export function project(lat: number, lon: number): { x: number; y: number } {
  const clat = Math.max(-85, Math.min(85, lat)), clon = Math.max(-180, Math.min(180, lon));
  return { x: ((clon + 180) / 360) * 100, y: ((85 - clat) / 170) * 100 };
}

// --- Server load SIMULATION (honest: not measured, never a real claim) ---
export function simulatedLoad(id: string, atMs: number): number {
  // Deterministic pseudo-load from id + 10-minute bucket, for UI preview only.
  let h = 0; const bucket = Math.floor(atMs / 600000);
  const s = `${id}:${bucket}`;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return 5 + (h % 81); // 5..85
}
export const SIMULATED_LABEL = "SIMULATED LOAD — preview only, not measured from any server";

// --- Account backend client (no live backend yet) ---
export function validateBackendUrl(v: string): string | null {
  const u = v.trim(); if (!u) return "Enter your account backend URL (https://…). None is live yet.";
  let parsed: URL; try { parsed = new URL(u); } catch { return "That is not a valid URL."; }
  if (parsed.protocol !== "https:" && parsed.hostname !== "localhost" && parsed.hostname !== "127.0.0.1")
    return "Backend must use https:// (localhost allowed for testing).";
  if (parsed.username || parsed.password) return "Do not put credentials in the URL.";
  return null;
}
export function backendHealthUrl(base: string): string {
  return base.trim().replace(/\/+$/, "") + "/health";
}

// --- Payment links placeholder (honest: nothing is for sale yet) ---
export const PLANS = [
  { id: "monthly", months: 1, label: "1 month", priceNote: "Price not set" },
  { id: "yearly", months: 12, label: "12 months", priceNote: "Price not set" },
] as const;
export const PAYMENT_NOTE = "Payments are not open yet — no checkout, no card is collected. Buttons stay disabled until a real server and payment provider exist.";

// --- AmneziaWG-style obfuscation parameters ---
export interface AmneziaParams { jc: number; jmin: number; jmax: number; s1: number; s2: number; h1: number; h2: number; h3: number; h4: number }
export const DEFAULT_AMNEZIA: AmneziaParams = { jc: 4, jmin: 40, jmax: 70, s1: 15, s2: 20, h1: 1, h2: 2, h3: 3, h4: 4 };
export function validateAmnezia(p: AmneziaParams): string | null {
  const ints = [p.jc, p.jmin, p.jmax, p.s1, p.s2, p.h1, p.h2, p.h3, p.h4];
  if (!ints.every(Number.isInteger)) return "All AmneziaWG values must be whole numbers.";
  if (p.jc < 1 || p.jc > 128) return "Jc (junk packets) must be 1–128.";
  if (p.jmin < 0 || p.jmax > 1280 || p.jmin > p.jmax) return "Need 0 ≤ Jmin ≤ Jmax ≤ 1280.";
  if (p.s1 < 0 || p.s1 > 64 || p.s2 < 0 || p.s2 > 64) return "S1/S2 padding must be 0–64.";
  const hs = [p.h1, p.h2, p.h3, p.h4];
  if (hs.some(h => h < 1 || h > 2147483647)) return "H1–H4 must be positive 32-bit values.";
  if (new Set(hs).size !== 4) return "H1–H4 must all be different.";
  return null;
}
export function amneziaSnippet(p: AmneziaParams): string {
  return ["# AmneziaWG obfuscation — add to [Interface] on BOTH client and server.",
    "# Requires AmneziaWG on both ends; stock WireGuard does not understand these lines.",
    `Jc = ${p.jc}`, `Jmin = ${p.jmin}`, `Jmax = ${p.jmax}`, `S1 = ${p.s1}`, `S2 = ${p.s2}`,
    `H1 = ${p.h1}`, `H2 = ${p.h2}`, `H3 = ${p.h3}`, `H4 = ${p.h4}`].join("\n");
}

// --- MTU optimizer (overhead math, not a measurement) ---
export type LinkType = "ethernet" | "pppoe" | "mobile" | "satellite";
export function recommendMtu(link: LinkType, obfuscation: boolean): { mtu: number; note: string } {
  const base = link === "ethernet" ? 1500 : link === "pppoe" ? 1492 : link === "mobile" ? 1400 : 1350;
  // WireGuard: 60B overhead IPv4 (20 IP + 8 UDP + 32 WG), 80B IPv6 worst case.
  let mtu = base - 80 - (obfuscation ? 64 : 0);
  mtu = Math.max(1280, Math.min(1420, mtu));
  return { mtu, note: `Path ${base} − WireGuard/IPv6 overhead${obfuscation ? " − obfuscation padding" : ""}. If pages stall, lower by 20 and retest; 1280 is the safe floor.` };
}

// --- DNS benchmark targets (browser DoH timing, indicative) ---
export const DNS_BENCH_TARGETS = [
  { name: "Cloudflare 1.1.1.1", doh: "https://cloudflare-dns.com/dns-query", dns: "1.1.1.1" },
  { name: "Google 8.8.8.8", doh: "https://dns.google/resolve", dns: "8.8.8.8" },
  { name: "Quad9 9.9.9.9", doh: "https://dns.quad9.net/dns-query", dns: "9.9.9.9" },
] as const;
export function rankDnsResults<T extends { ms: number | null }>(rows: T[]): T[] {
  return rows.slice().sort((a, b) => (a.ms ?? Infinity) - (b.ms ?? Infinity));
}

// --- Leak test history (local, capped, no IPs stored) ---
export interface LeakHistoryEntry { at: string; summary: string }
export function sanitizeLeakHistory(raw: unknown): LeakHistoryEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(e => e && typeof e === "object" && typeof (e as any).at === "string" && typeof (e as any).summary === "string")
    .map(e => ({ at: String((e as any).at).slice(0, 40), summary: String((e as any).summary).slice(0, 200) })).slice(0, 50);
}
export function pushLeakHistory(list: LeakHistoryEntry[], entry: LeakHistoryEntry): LeakHistoryEntry[] {
  return [entry, ...list].slice(0, 50);
}

// --- Peer pack ZIP (store-only, no dependency; contains private keys!) ---
const CRC_TABLE = (() => { const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
export function crc32(data: Uint8Array): number {
  let c = 0xffffffff; for (const b of data) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0;
}
export function buildZip(files: { name: string; text: string }[]): Uint8Array {
  const enc = new TextEncoder(); const chunks: Uint8Array[] = []; const central: Uint8Array[] = [];
  let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.name.replace(/[^\w.\-/ ]/g, "_").slice(0, 120) || "file.txt");
    const data = enc.encode(f.text); const crc = crc32(data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true); local.setUint16(4, 20, true); local.setUint16(6, 0x0800, true);
    local.setUint32(14, crc, true); local.setUint32(18, data.length, true); local.setUint32(22, data.length, true);
    local.setUint16(26, name.length, true);
    chunks.push(new Uint8Array(local.buffer), name, data);
    const cen = new DataView(new ArrayBuffer(46));
    cen.setUint32(0, 0x02014b50, true); cen.setUint16(4, 20, true); cen.setUint16(6, 20, true);
    cen.setUint16(8, 0x0800, true); cen.setUint32(16, crc, true);
    cen.setUint32(20, data.length, true); cen.setUint32(24, data.length, true);
    cen.setUint16(28, name.length, true); cen.setUint32(42, offset, true);
    central.push(new Uint8Array(cen.buffer), name);
    offset += 30 + name.length + data.length;
  }
  const centralSize = central.reduce((n, c) => n + c.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, centralSize, true); end.setUint32(16, offset, true);
  const out = new Uint8Array(offset + centralSize + 22); let pos = 0;
  for (const c of [...chunks, ...central, new Uint8Array(end.buffer)]) { out.set(c, pos); pos += c.length; }
  return out;
}
export function peerPackFiles(serverConf: string, clients: { name: string; conf: string }[]) {
  return [
    { name: "README.txt", text: "WICKED VPN peer pack.\nWARNING: these .conf files contain PRIVATE KEYS. Keep this zip private, never share it.\nServer: import wicked-home-server.conf into WireGuard on the home PC.\nEach device: import its own .conf (or scan its QR in the app).\n" },
    { name: "wicked-home-server.conf", text: serverConf },
    ...clients.map(c => ({ name: `wicked-home-${c.name.replace(/\s+/g, "-").toLowerCase()}.conf`, text: c.conf })),
  ];
}

// --- Full Spanish strings for v0.2.4 panels (parity-tested) ---
export const STRINGS3 = {
  en: { map: "Location map", simulated: "Simulated load preview", account: "Account", payment: "Plans & payment",
    obfuscation: "Obfuscation (AmneziaWG)", mtu: "MTU optimizer", dnsBench: "DNS benchmark",
    leakHistory: "Leak test history", peerPack: "Download peer pack (.zip)", sampleOnly: "Sample locations — not real servers yet." },
  es: { map: "Mapa de ubicaciones", simulated: "Carga simulada (vista previa)", account: "Cuenta", payment: "Planes y pago",
    obfuscation: "Ofuscación (AmneziaWG)", mtu: "Optimizador de MTU", dnsBench: "Prueba de DNS",
    leakHistory: "Historial de fugas", peerPack: "Descargar paquete de pares (.zip)", sampleOnly: "Ubicaciones de ejemplo — aún no son servidores reales." },
} as const;
export type String3Key = keyof typeof STRINGS3.en;
export function t3(lang: Lang, key: String3Key): string { return STRINGS3[lang][key] ?? STRINGS3.en[key]; }
