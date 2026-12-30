// v0.3.2 network connection helpers: real wg dump parsing, reconnect
// decision (toggle OFF by default), DNS/IPv6 config preparation, and the
// kill-switch ungate gate tied to the proof harness.
import { allowedIpsCoverage, allowedIpsFromConfig } from "./connection-options.ts";
export type WgStats = { rxBytes: number; txBytes: number; lastHandshakeAt: number | null; endpoint: string | null; stale: boolean };
export function parseWgDump(output: string, nowMs = Date.now()): WgStats {
  let rx = 0, tx = 0, hs = 0, endpoint: string | null = null;
  for (const line of String(output).split("\n")) {
    const p = line.trim().split("\t");
    if (p.length >= 8 && /^\d+$/.test(p[4])) {
      hs = Math.max(hs, Number(p[4])); rx += Number(p[5]) || 0; tx += Number(p[6]) || 0;
      if (p[2] && p[2] !== "(none)") endpoint = p[2];
    }
  }
  const lastHandshakeAt = hs > 0 ? hs * 1000 : null;
  return { rxBytes: rx, txBytes: tx, lastHandshakeAt, endpoint, stale: !lastHandshakeAt || nowMs - lastHandshakeAt > 180_000 };
}
export function formatBytes(n: number): string {
  if (!Number.isFinite(n) || n < 0) return "—";
  const u = ["B", "KB", "MB", "GB", "TB"]; let v = n, i = 0;
  while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
  return `${v.toFixed(i ? 1 : 0)} ${u[i]}`;
}
export function throughputMbps(prev: { rx: number; tx: number; at: number }, cur: { rx: number; tx: number; at: number }) {
  const dt = (cur.at - prev.at) / 1000;
  if (dt <= 0) return { down: 0, up: 0 };
  return { down: Math.max(0, (cur.rx - prev.rx) * 8 / dt / 1e6), up: Math.max(0, (cur.tx - prev.tx) * 8 / dt / 1e6) };
}
// Reconnect only when toggle ON, was connected, now faulted/stale, attempts left.
export function shouldReconnect(opts: { enabled: boolean; wasConnected: boolean; phase: string; attempts: number; maxAttempts?: number }): boolean {
  return Boolean(opts.enabled && opts.wasConnected && (opts.phase === "faulted" || opts.phase === "disconnected") && opts.attempts < (opts.maxAttempts ?? 5));
}
export const reconnectDelayMs = (attempt: number) => Math.min(30_000, 1000 * 2 ** Math.max(0, attempt));
// Ensure DNS inside tunnel + IPv6 default route; never invent DNS silently —
// caller passes chosen resolvers (IP literals only).
export function prepareTunnelConfig(config: string, dns: string[]): { ok: boolean; config: string; added: string[]; error?: string } {
  if (dns.some(d => !/^(\d{1,3}\.){3}\d{1,3}$/.test(d) && !/^[0-9a-fA-F:]+$/.test(d))) return { ok: false, config, added: [], error: "DNS must be IP literals" };
  let out = config; const added: string[] = [];
  if (dns.length && !/^\s*DNS\s*=/mi.test(out)) { out = out.replace(/(\[Interface\][^\[]*?)(?=\[Peer\]|$)/is, m => m.trimEnd() + `\nDNS = ${dns.join(", ")}\n`); added.push("dns"); }
  if (!allowedIpsCoverage(allowedIpsFromConfig(out)).ipv6Full && /AllowedIPs\s*=/i.test(out)) { out = out.replace(/(AllowedIPs\s*=\s*[^\n]*)/i, "$1, ::/0"); added.push("ipv6-default-route"); }
  if (!/PersistentKeepalive\s*=/i.test(out)) { out = out.replace(/(\[Peer\][^\[]*?)$/is, m => m.trimEnd() + "\nPersistentKeepalive = 25\n"); added.push("keepalive-25"); }
  return { ok: true, config: out, added };
}
// Kill switch may ungate ONLY with full proof harness pass on Windows.
export function killSwitchUngateReady(harnessVerdict: string, onWindows: boolean): boolean {
  return Boolean(onWindows && /PASS/.test(harnessVerdict) && !/GATED|FAIL/.test(harnessVerdict));
}
export const NET_KEYS = ["title","bundled","stats","reconnectNote","dnsNote","ksNote"] as const;
const STR: Record<string, Record<string, string>> = {
  en: { title: "Network connection", bundled: "Official WireGuard binaries are bundled — no separate WireGuard app needed.", stats: "Live handshake + traffic stats come from the service status poll.", reconnectNote: "Auto-reconnect is OFF by default; enable it in Settings.", dnsNote: "DNS is set inside the tunnel; IPv6 default route is added when missing.", ksNote: "Kill switch ungates only after the Windows proof harness passes." },
  es: { title: "Conexión de red", bundled: "Binarios oficiales de WireGuard incluidos — no necesitas la app separada.", stats: "Handshake y tráfico en vivo desde el servicio.", reconnectNote: "Reconexión automática APAGADA por defecto; actívala en Ajustes.", dnsNote: "DNS dentro del túnel; ruta IPv6 añadida si falta.", ksNote: "Kill switch solo tras pasar la prueba en Windows." },
};
export const tNet = (lang: string, k: string) => STR[lang]?.[k] ?? STR.en[k] ?? k;
