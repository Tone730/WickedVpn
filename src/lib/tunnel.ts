// v0.3.5 real tunnel client logic: leak audit, MTU auto, handshake
// watchdog, one-click assigned-server connect request shaping.
import { allowedIpsCoverage, allowedIpsFromConfig } from "./connection-options.ts";
export function mtuForPath(pathMtu = 1500, ipv6Outer = true): number {
  return Math.min(1420, Math.max(1280, (Number(pathMtu) || 1500) - (ipv6Outer ? 80 : 60)));
}
export interface TunnelAudit { ok: boolean; issues: string[] }
export function auditTunnelConfig(config: string): TunnelAudit {
  const c = String(config ?? ""); const issues: string[] = [];
  if (/^\s*(PreUp|PostUp|PreDown|PostDown|SaveConfig)\s*=/mi.test(c)) issues.push("script-hooks-present");
  const cov = allowedIpsCoverage(allowedIpsFromConfig(c));
  if (!cov.fullTunnel) issues.push("ipv4-not-full-tunnel");
  if (!cov.ipv6Full) issues.push("ipv6-not-full-tunnel-leak-risk");
  const dns = /^\s*DNS\s*=\s*([^\n]+)/mi.exec(c)?.[1]?.split(",").map(x => x.trim()) ?? [];
  if (!dns.length || dns.some(d => !/^(\d{1,3}\.){3}\d{1,3}$/.test(d) && !/^[0-9a-fA-F:]+$/.test(d))) issues.push("dns-missing-or-not-ip-literal");
  if (!/^\s*Endpoint\s*=\s*\S+:\d+/mi.test(c)) issues.push("endpoint-missing");
  if (!/PersistentKeepalive\s*=\s*(1[0-9]|2[0-9]|3[0-5])\b/i.test(c)) issues.push("keepalive-missing-or-odd");
  const mtu = Number(/^\s*MTU\s*=\s*(\d+)/mi.exec(c)?.[1] ?? 0);
  if (mtu && (mtu < 1280 || mtu > 1420)) issues.push("mtu-out-of-range");
  if (!/^\s*Address\s*=\s*\d+\.\d+\.\d+\.\d+\/32/mi.test(c)) issues.push("tunnel-address-missing");
  return { ok: issues.length === 0, issues };
}
// Substitute the locally-generated private key; it never leaves this PC.
export function finalizeAssignedConfig(config: string, privateKey: string): { ok: boolean; config: string; error?: string } {
  if (!/^[A-Za-z0-9+/]{43}=$/.test(privateKey)) return { ok: false, config: "", error: "Invalid local private key." };
  if (!config.includes("__WICKED_PRIVATE_KEY__")) return { ok: false, config: "", error: "Assigned config has no key placeholder — refusing." };
  const out = config.replace("__WICKED_PRIVATE_KEY__", privateKey);
  const audit = auditTunnelConfig(out);
  return audit.ok ? { ok: true, config: out } : { ok: false, config: "", error: "Leak audit failed: " + audit.issues.join(", ") };
}
export type WatchdogAction = "ok" | "wait" | "reconnect" | "fault";
export function handshakeWatchdog(opts: {
  phase: string; lastHandshakeAt: number | null; connectedSince: number | null;
  now?: number; reconnectEnabled: boolean; attempts: number;
}): { action: WatchdogAction; reason: string } {
  const now = opts.now ?? Date.now();
  if (opts.phase !== "connected") return { action: "wait", reason: "not connected" };
  const since = opts.connectedSince ?? now;
  if (!opts.lastHandshakeAt)
    return now - since > 45_000
      ? { action: opts.reconnectEnabled && opts.attempts < 5 ? "reconnect" : "fault", reason: "no handshake in 45s" }
      : { action: "wait", reason: "waiting for first handshake" };
  const age = now - opts.lastHandshakeAt;
  if (age <= 180_000) return { action: "ok", reason: `handshake ${Math.round(age / 1000)}s ago` };
  return { action: opts.reconnectEnabled && opts.attempts < 5 ? "reconnect" : "fault",
    reason: `handshake stale ${Math.round(age / 1000)}s — tunnel dead, not faking Connected` };
}
export function connectRequestBody(input: {
  accountNumber: string; deviceId: string; clientPublicKey: string;
  serverId?: string; country?: string; pathMtu?: number;
  portForward?: { protocol: string; internalPort: number } | null;
}) {
  const body: Record<string, unknown> = {
    accountNumber: input.accountNumber.replace(/\D/g, ""), deviceId: input.deviceId,
    clientPublicKey: input.clientPublicKey, pathMtu: input.pathMtu ?? 1500,
  };
  if (input.serverId) body.serverId = input.serverId;
  if (input.country) body.country = input.country;
  if (input.portForward) body.portForward = input.portForward;
  return body;
}
export const TUNNEL_NOTE = "One-click: backend checks your plan, assigns a server + tunnel IP, registers your peer, and returns a full-tunnel config (DNS inside, IPv6 routed, keepalive 25). Your private key is generated here and never sent. Port forwarding (Basic/Pro) allocates a real external port; the server applies the NAT rule on sync.";
export const STRINGS7 = {
  en: { title: "Real tunnel — one-click connect", connect: "Connect to assigned server", pf: "Request port forward (Basic/Pro)", backend: "Backend URL", account: "Account number" },
  es: { title: "Túnel real — conectar", connect: "Conectar al servidor asignado", pf: "Pedir puerto (Basic/Pro)", backend: "URL del backend", account: "Número de cuenta" },
};
export const t7 = (lang: string, k: keyof typeof STRINGS7.en) => (STRINGS7 as any)[lang]?.[k] ?? STRINGS7.en[k];
