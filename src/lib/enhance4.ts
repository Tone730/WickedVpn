// v0.2.5 enhancements: pure, testable helpers. Honesty rules: earnings are
// estimates with user-supplied rates (no rate/payout exists yet), multi-hop
// chains are plans until real servers exist, kill-switch test mode never
// claims enforcement while the engine gate is closed.
import type { Lang } from "./enhance2";
import { allowedIpsCoverage } from "./connection-options.ts";

// --- Residential node earnings dashboard (honest estimate only) ---
export const EARNINGS_NOTE = "Estimate only — no payout rate, customers, or payments exist yet. Real earnings are $0 until residential nodes serve paying users.";
export interface EarningsInput { gbPerDay: number; ratePerGb: number; uptimePct: number; }
export function estimateEarnings(i: EarningsInput): { daily: number; monthly: number; yearly: number } | null {
  if (![i.gbPerDay, i.ratePerGb, i.uptimePct].every(Number.isFinite)) return null;
  if (i.gbPerDay < 0 || i.ratePerGb < 0 || i.uptimePct < 0 || i.uptimePct > 100) return null;
  const daily = i.gbPerDay * i.ratePerGb * (i.uptimePct / 100);
  return { daily, monthly: daily * 30, yearly: daily * 365 };
}

// --- Multi-hop chain builder (plan only until real servers exist) ---
export interface Hop { id: string; city: string; latencyMs: number | null; sample: boolean; }
export function validateChain(hops: Hop[]): string | null {
  if (hops.length < 2) return "Pick at least 2 hops (entry + exit).";
  if (hops.length > 3) return "Max 3 hops — more only adds delay.";
  const ids = new Set(hops.map(h => h.id));
  if (ids.size !== hops.length) return "Each hop must be a different location.";
  return null;
}
export function chainStats(hops: Hop[]): { totalLatencyMs: number; speedNote: string; sampleOnly: boolean } {
  const total = hops.reduce((a, h) => a + (h.latencyMs ?? 0), 0);
  return {
    totalLatencyMs: total,
    speedNote: hops.length >= 3 ? "3 hops: strongest privacy, slowest." : "2 hops: balanced privacy/speed.",
    sampleOnly: hops.some(h => h.sample),
  };
}
export const CHAIN_NOTE = "Chain is a plan only — sample locations cannot carry traffic until real servers exist.";

// --- Port forwarding manager ---
export interface PortForward { id: string; label: string; protocol: "tcp" | "udp" | "both"; externalPort: number; internalPort: number; enabled: boolean; }
export function validatePortForward(p: PortForward, existing: PortForward[]): string | null {
  if (!p.label.trim()) return "Give it a name.";
  for (const port of [p.externalPort, p.internalPort])
    if (!Number.isInteger(port) || port < 1 || port > 65535) return "Ports must be 1-65535.";
  if (p.externalPort < 1024) return "External port must be 1024+ (low ports are reserved/blocked).";
  const clash = existing.some(e => e.id !== p.id && e.enabled && p.enabled &&
    e.externalPort === p.externalPort && (e.protocol === "both" || p.protocol === "both" || e.protocol === p.protocol));
  if (clash) return "That external port/protocol is already forwarded.";
  return null;
}
export function sanitizePortForwards(raw: unknown): PortForward[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((p): p is PortForward => !!p && typeof p === "object" &&
    typeof (p as PortForward).id === "string" && typeof (p as PortForward).label === "string" &&
    ["tcp", "udp", "both"].includes((p as PortForward).protocol) &&
    Number.isInteger((p as PortForward).externalPort) && Number.isInteger((p as PortForward).internalPort))
    .slice(0, 32).map(p => ({ ...p, enabled: Boolean(p.enabled) }));
}
export const PORT_FORWARD_NOTE = "Saved locally. Forwarding only works once connected to a real server that supports it — nothing is forwarded yet.";

// --- Kill-switch test mode (checklist, never a fake pass) ---
export const KILL_SWITCH_STEPS = [
  "Connect to a real server (home server or VPS).",
  "Confirm your public IP changed (IP checker).",
  "Kill the tunnel process / unplug the server.",
  "Confirm web pages stop loading instead of loading on your real IP.",
  "Reconnect and confirm traffic flows again.",
] as const;
export function killSwitchVerdict(checked: boolean[], engineReady: boolean): string {
  if (!engineReady) return "NOT TESTABLE YET — kill switch is gated off until proven on Windows. This checklist cannot pass yet.";
  const done = checked.filter(Boolean).length;
  return done === KILL_SWITCH_STEPS.length ? "All steps checked — record the date; retest after updates."
    : `${done}/${KILL_SWITCH_STEPS.length} steps checked.`;
}

// --- Speed optimizer recommendations ---
export interface SpeedInput { latencyMs: number; protocol: string; mtu: number; dnsMs: number; hops: number; }
export function speedRecommendations(i: SpeedInput): string[] {
  const out: string[] = [];
  if (i.latencyMs > 80) out.push("Pick a nearer location — latency over 80ms is the biggest speed loss.");
  if (i.protocol !== "wireguard") out.push("Use WireGuard — fastest protocol here.");
  if (i.mtu > 1420) out.push("Lower MTU to 1280-1420 to avoid fragmentation on WireGuard.");
  if (i.mtu < 1200) out.push("MTU under 1200 wastes bandwidth — try 1280+.");
  if (i.dnsMs > 60) out.push("Switch DNS preset (run DNS benchmark) — slow DNS feels like slow internet.");
  if (i.hops > 1) out.push("Multi-hop costs speed — use 1 hop for downloads/gaming.");
  if (!out.length) out.push("Settings look fast already. Nearby WireGuard server is the main win.");
  return out;
}

// --- WireGuard config import (file / QR-decoded text) ---
export interface ImportedConfig { ok: boolean; error?: string; endpoint?: string; allowedIps?: string; dns?: string; fullTunnel: boolean; }
export function parseWireGuardImport(text: string): ImportedConfig {
  const fail = (error: string): ImportedConfig => ({ ok: false, error, fullTunnel: false });
  if (!text || text.length > 65536) return fail("Config is empty or too large.");
  if (!/\[Interface\]/.test(text) || !/\[Peer\]/.test(text)) return fail("Not a WireGuard config (missing [Interface]/[Peer]).");
  if (/^\s*(PreUp|PostUp|PreDown|PostDown)\s*=/mi.test(text)) return fail("Config has script hooks (PreUp/PostUp) — refused for safety.");
  const get = (k: string) => text.match(new RegExp(`^\\s*${k}\\s*=\\s*(.+)$`, "mi"))?.[1]?.trim();
  if (!get("PrivateKey")) return fail("Missing PrivateKey.");
  if (!get("PublicKey")) return fail("Missing peer PublicKey.");
  const endpoint = get("Endpoint");
  if (!endpoint) return fail("Missing Endpoint.");
  const allowedIps = get("AllowedIPs") ?? "";
  return { ok: true, endpoint, allowedIps, dns: get("DNS"),
    fullTunnel: allowedIpsCoverage(allowedIps).fullTunnel };
}
export const QR_IMPORT_NOTE = "Camera scan needs BarcodeDetector support; file import always works. Imported keys stay on this device — never share a config QR, it contains your private key.";

// --- EN/ES strings (parity tested) ---
export const STRINGS4 = {
  en: { earnings: "Residential earnings", chain: "Multi-hop chain builder", ports: "Port forwarding",
    killtest: "Kill-switch test mode", speed: "Speed optimizer", qrimport: "Import config (file / QR)" },
  es: { earnings: "Ganancias residenciales", chain: "Cadena multi-salto", ports: "Reenvío de puertos",
    killtest: "Prueba del kill switch", speed: "Optimizador de velocidad", qrimport: "Importar config (archivo / QR)" },
} as const;
export type String4Key = keyof typeof STRINGS4.en;
export function t4(lang: Lang, key: String4Key): string { return STRINGS4[lang][key] ?? STRINGS4.en[key]; }

// --- Benchmark checklist vs paid VPN ($5/mo replacement bar) ---
export interface BenchItem { id: string; label: string; target: string; how: string; }
export const BENCHMARK: BenchItem[] = [
  { id: "speed", label: "Speed", target: "≥80% of no-VPN speed on nearby server", how: "Speed test off vs on, same server, 3 runs" },
  { id: "locations", label: "Locations", target: "Home + at least 1 other city he actually uses", how: "Connect each, check IP city" },
  { id: "killswitch", label: "Kill switch", target: "No traffic on real IP when tunnel drops", how: "Kill-switch test mode steps" },
  { id: "leak", label: "Leaks", target: "DNS/IPv6/WebRTC show server, not home", how: "Leak tests panel while connected" },
  { id: "reconnect", label: "Reconnect", target: "Auto-reconnects after sleep/Wi-Fi drop <30s", how: "Sleep PC, wake, time to Connected" },
  { id: "streaming", label: "Streaming/gaming", target: "His actual apps work, ping playable", how: "Use them for a day, note blocks/lag" },
];
export function benchmarkVerdict(results: Record<string, boolean>): string {
  const passed = BENCHMARK.filter(b => results[b.id]).length;
  if (passed === BENCHMARK.length) return "All checks pass — worth cancelling the $5/mo VPN.";
  return `${passed}/${BENCHMARK.length} pass — keep the paid VPN until the rest pass. Honest bar, no fake replacement claim.`;
}

// --- Mullvad gap round: obfuscation transports, DAITA, device manager ---
export const TRANSPORTS = [
  { id: "udp", label: "WireGuard UDP (fastest)", note: "Default. Blocked on some strict networks." },
  { id: "tcp", label: "WireGuard over TCP", note: "Slower, gets through UDP-blocking networks. Needs server support." },
  { id: "quic", label: "WireGuard over QUIC", note: "Looks like HTTPS traffic. Needs server support." },
  { id: "shadowsocks", label: "Shadowsocks bridge", note: "Bridge for censored networks. Needs a bridge server." },
] as const;
export const DAITA_NOTE = "DAITA-style traffic-pattern defense (padding/cover traffic) needs server support — toggle records your preference only, nothing is padded yet.";
export function sanitizeDevices(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return [...new Set(raw.filter((d): d is string => typeof d === "string" && d.trim().length > 0)
    .map(d => d.trim().slice(0, 40)))].slice(0, 5); // Mullvad-style 5-device cap
}
export const DEVICE_NOTE = "Device list is local until the account backend is live — removing here does not revoke a key yet. Rotate keys in Home Server to truly cut a device off.";
