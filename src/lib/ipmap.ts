// v0.3.6: connected-IP map, before/after IP hiding verification, privacy
// verdict, fastest-server + speed tuning, extra connection methods.
// Honesty: IP location comes from a real lookup service response parsed
// here; nothing is invented. If lookup fails or wasn't run, verdicts say
// "unknown" — never a fake pass. Lookup only happens when the user presses
// check, or enables the auto-check toggle (OFF by default).
// Equirectangular projection (same math as enhance3.project; inlined so
// Node tests can import this .ts directly without extension resolution).
export function project(lat: number, lon: number): { x: number; y: number } {
  const clat = Math.max(-85, Math.min(85, lat)), clon = Math.max(-180, Math.min(180, lon));
  return { x: ((clon + 180) / 360) * 100, y: ((85 - clat) / 170) * 100 };
}

export interface IpInfo {
  ip: string; city: string; region: string; country: string; countryCode: string;
  lat: number; lon: number; isp: string; asn: string; source: string; at: number;
}
export const IP_LOOKUP_ENDPOINTS = [
  { id: "ipapi", url: "https://ipapi.co/json/", note: "ipapi.co (free, no key)" },
  { id: "ipwhois", url: "https://ipwho.is/", note: "ipwho.is (free, no key)" },
] as const;
export const IP_LOOKUP_PRIVACY_NOTE =
  "Checking sends a request to the lookup service, which sees the IP being checked (your VPN exit IP when connected). Nothing is sent until you press check or enable auto-check (OFF by default). Before/after IPs are stored only on this device.";

const IPV4 = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/;
export const isIp = (v: unknown): v is string =>
  typeof v === "string" && (IPV4.test(v) || /^[0-9a-fA-F:]*:[0-9a-fA-F:]+$/.test(v));
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const str = (v: unknown, max = 80) => (typeof v === "string" ? v.slice(0, max) : "");

/** Normalize ipapi.co / ipwho.is responses. Returns null on anything bogus. */
export function parseIpLookup(raw: unknown, source: string, at = Date.now()): IpInfo | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, any>;
  if (r.error === true || r.success === false) return null;
  const ip = r.ip ?? r.query;
  const lat = num(r.latitude ?? r.lat), lon = num(r.longitude ?? r.lon);
  if (!isIp(ip) || lat === null || lon === null) return null;
  if (lat < -90 || lat > 90 || lon < -180 || lon > 180) return null;
  return {
    ip, lat, lon, at, source,
    city: str(r.city) || "Unknown city",
    region: str(r.region ?? r.regionName),
    country: str(r.country_name ?? r.country) || "Unknown country",
    countryCode: str(r.country_code ?? r.countryCode, 4).toUpperCase(),
    isp: str(r.org ?? r.connection?.isp ?? r.isp),
    asn: str(r.asn ?? (r.connection?.asn ? `AS${r.connection.asn}` : ""), 24),
  };
}
/** Pin in 100x50 world-map coords (same projection as worldmap.projectMap). */
export const pinFor = (info: Pick<IpInfo, "lat" | "lon">) => ({
  x: ((Math.max(-180, Math.min(180, info.lon)) + 180) / 360) * 100,
  y: ((90 - Math.max(-90, Math.min(90, info.lat))) / 180) * 50,
});
/** Quadratic arc between two map pins (SVG path, viewBox 0 0 100 50). */
export function arcPath(a: { x: number; y: number }, b: { x: number; y: number }): string {
  const ax = a.x, ay = a.y, bx = b.x, by = b.y;
  const mx = (ax + bx) / 2, my = Math.min(ay, by) - Math.max(4, Math.abs(bx - ax) * 0.25);
  return `M ${ax.toFixed(2)} ${ay.toFixed(2)} Q ${mx.toFixed(2)} ${my.toFixed(2)} ${bx.toFixed(2)} ${by.toFixed(2)}`;
}

// --- Before/after IP hiding verdict ---
export type HideVerdict = "hidden" | "not-hidden" | "unknown";
export function ipHideVerdict(before: IpInfo | null, after: IpInfo | null, connected: boolean):
  { verdict: HideVerdict; detail: string } {
  if (!after) return { verdict: "unknown", detail: "No IP check run yet — press Check my IP." };
  if (!connected) return { verdict: "unknown", detail: `Not connected. Websites see ${after.ip} (${after.city}, ${after.country}).` };
  if (!before) return { verdict: "unknown", detail: `Connected exit IP is ${after.ip} (${after.city}, ${after.country}). No before-IP saved, so change can't be proven — disconnect, check IP, reconnect, check again.` };
  if (before.ip === after.ip)
    return { verdict: "not-hidden", detail: `IP did NOT change (${after.ip}). Traffic is not going through the tunnel, or the tunnel exits at your own connection (home server on same network).` };
  return { verdict: "hidden", detail: `IP changed: ${before.ip} (${before.city}) → ${after.ip} (${after.city}, ${after.country}). Websites see the exit IP, not yours.` };
}
/** Location switch: did the exit actually move to the picked place? */
export function locationMatch(after: IpInfo | null, picked: { city: string; country: string } | null):
  { match: boolean | null; detail: string } {
  if (!after || !picked) return { match: null, detail: "Pick a location and run an IP check to verify the exit moved." };
  const city = picked.city.split(" (")[0].toLowerCase();
  const ok = after.city.toLowerCase() === city || after.country.toLowerCase() === picked.country.toLowerCase();
  return { match: ok, detail: ok
    ? `Exit location matches your pick (${after.city}, ${after.country}).`
    : `Exit is ${after.city}, ${after.country} — not ${picked.city}, ${picked.country} yet. Sample locations have no real server; a real/home server exit shows its own city.` };
}

// --- Privacy verdict: combines IP change + leak checks, no fake pass ---
export interface PrivacyInput {
  ip: HideVerdict; dns: string; webrtc: string; ipv6: string; killSwitchProven: boolean;
}
export function privacyVerdict(p: PrivacyInput): { score: number; grade: string; lines: string[] } {
  const lines: string[] = []; let score = 0;
  if (p.ip === "hidden") { score += 40; lines.push("IP hidden (changed after connect) +40"); }
  else lines.push(p.ip === "not-hidden" ? "IP NOT hidden +0" : "IP change unproven +0");
  const leak = (name: string, s: string, pts: number) => {
    if (s === "pass" || s === "ok") { score += pts; lines.push(`${name} check passed +${pts}`); }
    else if (s === "leak" || s === "fail") lines.push(`${name} LEAK detected +0`);
    else lines.push(`${name} not proven (${s || "not-run"}) +0`);
  };
  leak("DNS", p.dns, 20); leak("WebRTC", p.webrtc, 15); leak("IPv6", p.ipv6, 15);
  if (p.killSwitchProven) { score += 10; lines.push("Kill switch proven on Windows +10"); }
  else lines.push("Kill switch not proven yet +0");
  const grade = score >= 90 ? "Strong" : score >= 60 ? "Good" : score >= 40 ? "Partial" : "Not protected / unproven";
  return { score, grade, lines };
}

// --- Speed: fastest server by measured latency + load, tuning profile ---
export interface SpeedCandidate { id: string; city: string; country: string; latencyMs: number | null; loadPct: number | null; sample?: boolean; status?: string }
export function speedScore(c: SpeedCandidate): number {
  if (["down", "stale", "disabled"].includes(c.status ?? "")) return Infinity;
  const lat = c.latencyMs ?? 999, load = c.loadPct ?? 100;
  // Latency dominates perceived speed; load adds queueing. Sample data is
  // ranked but flagged — never presented as a measured real server.
  return lat + load * 1.2 + (c.sample ? 10000 : 0);
}
export function fastestServer<T extends SpeedCandidate>(list: T[]): { best: T | null; ranked: T[]; note: string } {
  const ranked = list.slice().filter(c => speedScore(c) !== Infinity).sort((a, b) => speedScore(a) - speedScore(b));
  const best = ranked[0] ?? null;
  return { best, ranked, note: !best ? "No server to rank."
    : best.sample ? `${best.city} ranks first on SAMPLE latency/load — real speed needs a real server + measured ping.`
    : `${best.city} is fastest by latency + load. Re-check after connecting; load changes.` };
}
export function speedTuning(opts: { linkMtu?: number; method?: string; nat?: boolean; mobile?: boolean }):
  { mtu: number; keepalive: number; notes: string[] } {
  const method = opts.method ?? "wireguard";
  const overhead = method === "openvpn" ? 100 : method === "amneziawg" ? 124 : 80;
  const base = opts.linkMtu ?? (opts.mobile ? 1400 : 1500);
  const mtu = Math.max(1280, Math.min(1420, base - overhead));
  const keepalive = opts.mobile ? 25 : opts.nat ? 25 : 0;
  const notes = [
    `MTU ${mtu} (path ${base} − ${overhead}B ${method} overhead). Stalls on big pages = lower by 20.`,
    keepalive ? "PersistentKeepalive 25s keeps NAT mappings open (needed behind home routers/mobile)." : "Keepalive off on a public-IP wired link saves battery/bandwidth; turn on 25s if the tunnel drops when idle.",
    "WireGuard is the fastest method; OpenVPN TCP 443 is the slow fallback for blocked networks.",
    "Closest server + lowest load wins. Multi-hop and obfuscation always cost speed — use only when needed.",
  ];
  return { mtu, keepalive, notes };
}

// --- More connection methods (validated imports, honest status) ---
export const EXTRA_METHODS = [
  { id: "ikev2", name: "IKEv2/IPsec", transport: "UDP 500/4500", status: "config-import",
    note: "Built into Windows/iOS/Android, great on mobile network switches. Needs server certs — profile validated, engine is the OS." },
  { id: "vless-reality", name: "VLESS + REALITY", transport: "TCP 443, TLS-camouflaged", status: "config-import",
    note: "Strong censorship resistance (looks like real HTTPS). Bundled Xray starts in-app; SOCKS5 proxy, not full-device." },
  { id: "hysteria2", name: "Hysteria2", transport: "UDP QUIC, congestion-tuned", status: "config-import",
    note: "Very fast on lossy/mobile links. Bundled Hysteria2 starts in-app; SOCKS5 proxy, not full-device." },
  { id: "tuic", name: "TUIC v5", transport: "UDP QUIC", status: "config-import",
    note: "Low-latency QUIC proxy. Config validated only." },
  { id: "sstp", name: "SSTP", transport: "TCP 443 TLS", status: "preference-only",
    note: "Windows-native RAS, passes strict firewalls, connects in-app. Slower, Microsoft-designed." },
  { id: "wireguard-stealth", name: "WireGuard stealth (UDP→TCP/WS)", transport: "TCP 443 wrap", status: "preference-only",
    note: "Wraps WireGuard for UDP-blocked networks; needs wstunnel endpoint on server. Costs speed." },
] as const;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function parseProxyUri(uri: string): { ok: boolean; error?: string; protocol?: string; host?: string; port?: number; security?: string } {
  const m = String(uri ?? "").trim().match(/^(vless|hysteria2|hy2|tuic):\/\/([^@]+)@([a-zA-Z0-9.-]+):(\d{1,5})(?:\?([^#]*))?(?:#.*)?$/i);
  if (!m) return { ok: false, error: "Expected vless://uuid@host:port?… , hysteria2://pass@host:port or tuic://uuid:pass@host:port" };
  const protocol = m[1].toLowerCase() === "hy2" ? "hysteria2" : m[1].toLowerCase();
  const cred = decodeURIComponent(m[2]);
  if (protocol === "vless" && !UUID.test(cred)) return { ok: false, error: "VLESS credential must be a UUID." };
  if (protocol === "tuic" && !UUID.test(cred.split(":")[0])) return { ok: false, error: "TUIC credential must start with a UUID." };
  if (protocol === "hysteria2" && cred.length < 8) return { ok: false, error: "Hysteria2 password too short (8+)." };
  const port = Number(m[4]);
  if (port < 1 || port > 65535) return { ok: false, error: "Port invalid." };
  const params = new URLSearchParams(m[5] ?? "");
  const security = params.get("security") ?? (protocol === "vless" ? "none" : "tls");
  if (protocol === "vless" && security === "none")
    return { ok: false, error: "VLESS with security=none sends traffic unencrypted — refused. Use reality or tls." };
  return { ok: true, protocol, host: m[3], port, security };
}

export const STRINGS7 = {
  en: { title: "Your IP on the map", check: "Check my IP", before: "Before (real IP)", after: "Now (exit IP)",
    auto: "Auto-check IP when connection changes", speed: "Fastest server + speed tuning", privacy: "IP hiding verification" },
  es: { title: "Tu IP en el mapa", check: "Comprobar mi IP", before: "Antes (IP real)", after: "Ahora (IP de salida)",
    auto: "Comprobar IP al cambiar la conexión", speed: "Servidor más rápido + velocidad", privacy: "Verificación de IP oculta" },
} as const;
export function t7(lang: "en" | "es", key: keyof typeof STRINGS7.en) { return STRINGS7[lang][key] ?? STRINGS7.en[key]; }
