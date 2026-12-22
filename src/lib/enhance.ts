// v0.2.2 enhancements: pure, testable helpers. No secrets are persisted here.
import type { HomeServerInput, WgKeyPair } from "./home-server";

export const DNS_PRESETS = [
  { name: "Cloudflare 1.1.1.1", dns: "1.1.1.1" },
  { name: "Cloudflare malware-block 1.1.1.2", dns: "1.1.1.2" },
  { name: "Quad9 9.9.9.9", dns: "9.9.9.9" },
  { name: "Google 8.8.8.8", dns: "8.8.8.8" },
  { name: "AdGuard 94.140.14.14", dns: "94.140.14.14" },
] as const;

export const DDNS_PROVIDERS = [
  { name: "DuckDNS (free)", signup: "https://www.duckdns.org", template: "https://www.duckdns.org/update?domains={host}&token={token}&ip=" },
  { name: "No-IP (free tier)", signup: "https://www.noip.com", template: "https://dynupdate.no-ip.com/nic/update?hostname={host}" },
  { name: "Dynu (free)", signup: "https://www.dynu.com", template: "https://api.dynu.com/nic/update?hostname={host}" },
] as const;

export function validateDdnsHost(host: string): string | null {
  const h = host.trim().toLowerCase();
  if (!h) return "Enter your DDNS hostname.";
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(h)) return "DDNS hostname must look like name.duckdns.org — no scheme or path.";
  return null;
}
export function ddnsUpdateUrl(template: string, host: string): string {
  // Token is never collected/stored by Wicked; user pastes their own in the provider/router.
  return template.replace("{host}", encodeURIComponent(host.trim())).replace("{token}", "YOUR_TOKEN");
}

export type PeerSpec = { name: string; keys: WgKeyPair };
export function sanitizePeerName(name: string, i: number): string {
  const clean = name.trim().replace(/[^a-zA-Z0-9 _-]/g, "").slice(0, 32);
  return clean || `Device ${i + 1}`;
}
/** Multi-peer home server: server conf lists every peer, each client gets 10.66.66.(2+i). */
export function buildMultiPeerConfigs(input: HomeServerInput, server: WgKeyPair, peers: PeerSpec[]) {
  if (!peers.length) throw new Error("At least one peer is required.");
  if (peers.length > 50) throw new Error("Max 50 peers.");
  const host = input.endpointHost.trim();
  const named = peers.map((p, i) => ({ ...p, name: sanitizePeerName(p.name, i), ip: `10.66.66.${i + 2}` }));
  const serverConf = [
    "# WICKED VPN home server — paste into WireGuard for Windows (Add empty tunnel), Activate.",
    `# Router: forward UDP ${input.port} to this PC. CGNAT connections cannot host.`,
    "[Interface]", `PrivateKey = ${server.privateKey}`, "Address = 10.66.66.1/24", `ListenPort = ${input.port}`, "",
    ...named.flatMap(p => ["[Peer]", `# ${p.name}`, `PublicKey = ${p.keys.publicKey}`, `AllowedIPs = ${p.ip}/32`, ""]),
  ].join("\n");
  const clientConfs = named.map(p => ({
    name: p.name, ip: p.ip,
    conf: [
      `# WICKED VPN home client — ${p.name}. Import into the WireGuard app (or scan the QR).`,
      "[Interface]", `PrivateKey = ${p.keys.privateKey}`, `Address = ${p.ip}/32`, `DNS = ${input.dns.trim()}`, "",
      "[Peer]", `PublicKey = ${server.publicKey}`, `Endpoint = ${host}:${input.port}`,
      "AllowedIPs = 0.0.0.0/0", "PersistentKeepalive = 25", "",
    ].join("\n"),
  }));
  return { serverConf, clientConfs };
}

export function redactLog(text: string): string {
  return text
    .replace(/[A-Za-z0-9+/]{43}=/g, "[REDACTED-KEY]")
    .replace(/(PrivateKey|PresharedKey|token|password|secret)\s*[=:]\s*\S+/gi, "$1=[REDACTED]")
    .replace(/\b\d{1,3}(\.\d{1,3}){3}\b/g, m => m.startsWith("10.") || m.startsWith("192.168.") || m.startsWith("127.") ? m : "[REDACTED-IP]");
}
export type LogEntry = { at: string; level: "info" | "warn" | "error"; message: string };
export function makeLogEntry(level: LogEntry["level"], message: string, now = new Date()): LogEntry {
  return { at: now.toISOString(), level, message: redactLog(message).slice(0, 500) };
}
export function appendLog(log: LogEntry[], entry: LogEntry, cap = 200): LogEntry[] {
  return [...log, entry].slice(-cap);
}

export type StatSample = { at: number; latencyMs: number };
export function statsSummary(samples: StatSample[]) {
  if (!samples.length) return { count: 0, min: 0, max: 0, avg: 0, jitter: 0 };
  const vals = samples.map(s => s.latencyMs);
  const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
  const jitter = vals.length > 1 ? vals.slice(1).reduce((a, v, i) => a + Math.abs(v - vals[i]), 0) / (vals.length - 1) : 0;
  return { count: vals.length, min: Math.min(...vals), max: Math.max(...vals), avg: Math.round(avg), jitter: Math.round(jitter) };
}
export function sparklinePoints(samples: StatSample[], width = 300, height = 64): string {
  if (!samples.length) return "";
  const max = Math.max(...samples.map(s => s.latencyMs), 1);
  return samples.map((s, i) => {
    const x = samples.length === 1 ? width / 2 : (i / (samples.length - 1)) * width;
    const y = height - (s.latencyMs / max) * (height - 6) - 3;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(" ");
}

const SETTINGS_KEYS = ["wicked.preferences", "wicked.favorites", "wicked.recents", "wicked.selectedLocation", "wicked.proxyProfiles", "wicked.splitTunnel", "wicked.automationRules"] as const;
export function exportSettings(store: Record<string, string | null>): string {
  const out: Record<string, unknown> = { app: "wicked-vpn", version: "0.2.2", exportedAt: new Date().toISOString(), settings: {} };
  for (const k of SETTINGS_KEYS) {
    const v = store[k];
    if (v == null) continue;
    try { (out.settings as Record<string, unknown>)[k] = JSON.parse(v); }
    catch { (out.settings as Record<string, unknown>)[k] = v; }
  }
  return JSON.stringify(out, null, 2);
}
export function parseImportedSettings(text: string): Record<string, string> | null {
  try {
    const j = JSON.parse(text);
    if (!j || j.app !== "wicked-vpn" || typeof j.settings !== "object" || !j.settings) return null;
    const out: Record<string, string> = {};
    for (const k of SETTINGS_KEYS) {
      if (!(k in j.settings)) continue;
      const v = j.settings[k];
      out[k] = typeof v === "string" ? v : JSON.stringify(v);
      if (/PrivateKey|[A-Za-z0-9+/]{43}=/.test(out[k])) return null; // never import secrets
    }
    return out;
  } catch { return null; }
}

export function compareVersions(a: string, b: string): number {
  const pa = a.replace(/^v/, "").split(".").map(Number), pb = b.replace(/^v/, "").split(".").map(Number);
  for (let i = 0; i < 3; i++) { const d = (pa[i] || 0) - (pb[i] || 0); if (d) return Math.sign(d); }
  return 0;
}

export type SplitTunnel = { mode: "off" | "include" | "exclude"; apps: string[] };
export const DEFAULT_SPLIT: SplitTunnel = { mode: "off", apps: [] };
export function sanitizeSplitTunnel(raw: unknown): SplitTunnel {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_SPLIT };
  const r = raw as Record<string, unknown>;
  const mode = r.mode === "include" || r.mode === "exclude" ? r.mode : "off";
  const apps = Array.isArray(r.apps)
    ? [...new Set(r.apps.filter(a => typeof a === "string").map(a => (a as string).trim().slice(0, 80)).filter(Boolean))].slice(0, 100)
    : [];
  return { mode, apps };
}
