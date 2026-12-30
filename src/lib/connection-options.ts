// v0.8.7 connection options (Advanced, every toggle OFF by default).
// Applied in-service to the provisioned Wicked config only — the main
// one-tap CONNECT path is unchanged when all toggles are off.
export interface ConnectionOptions {
  tcpFallback: boolean;   // WireGuard over TCP/443 (wstunnel) for UDP-blocked networks
  adBlockDns: boolean;    // ad/tracker-blocking DNS inside the tunnel
  allowLan: boolean;      // local network (printer/NAS) stays reachable
  compatMtu: boolean;     // MTU 1280 for networks that break 1420
}
export const DEFAULT_CONNECTION_OPTIONS: ConnectionOptions = {
  tcpFallback: false, adBlockDns: false, allowLan: false, compatMtu: false,
};
export const ADBLOCK_DNS = ["94.140.14.14", "94.140.15.15"]; // AdGuard public DNS
export const COMPAT_MTU = 1280;
export const TCP_FALLBACK_LOCAL_PORT = 51821;
export const TCP_FALLBACK_PREFIX = "wg-tcp";
// 0.0.0.0/0 minus RFC1918 + link-local, so LAN traffic bypasses the tunnel.
// IPv6 is split ::/1+8000::/1 (same coverage as ::/0): a literal ::/0
// makes WireGuard for Windows enable block-untunneled-traffic WFP rules
// that allow only the Endpoint IP out — in TCP mode the endpoint is
// 127.0.0.1, so wstunnel's own TCP to the server got blocked and the
// handshake timed out (John's PC, 2026-12-29). Split routes avoid it.
export const LAN_BYPASS_ALLOWED_IPS =
  "0.0.0.0/5, 8.0.0.0/7, 11.0.0.0/8, 12.0.0.0/6, 16.0.0.0/4, 32.0.0.0/3, 64.0.0.0/2, 128.0.0.0/3, 160.0.0.0/5, 168.0.0.0/8, 169.0.0.0/9, 169.128.0.0/10, 169.192.0.0/11, 169.224.0.0/12, 169.240.0.0/13, 169.248.0.0/14, 169.252.0.0/15, 169.255.0.0/16, 170.0.0.0/7, 172.0.0.0/12, 172.32.0.0/11, 172.64.0.0/10, 172.128.0.0/9, 173.0.0.0/8, 174.0.0.0/7, 176.0.0.0/4, 192.0.0.0/9, 192.128.0.0/11, 192.160.0.0/13, 192.169.0.0/16, 192.170.0.0/15, 192.172.0.0/14, 192.176.0.0/12, 192.192.0.0/10, 193.0.0.0/8, 194.0.0.0/7, 196.0.0.0/6, 200.0.0.0/5, 208.0.0.0/4, 224.0.0.0/3, ::/1, 8000::/1";

// Full-coverage check for AllowedIPs, split-route aware (v0.8.10): the
// TCP/LAN rewrites deliberately avoid literal 0.0.0.0/0 and ::/0 (WFP
// block-untunneled rules), using splits like 0.0.0.0/1+128.0.0.0/1 and
// ::/1+8000::/1, or near-full bypass sets (server /32 or RFC1918
// excluded). Coverage is the UNION of intervals — overlapping entries
// cannot fake full coverage by double-counting.
export interface AllowedIpsCoverage {
  ipv4Full: boolean; ipv6Full: boolean;
  ipv4Fraction: number; // 0..1 union coverage of IPv4 space
  fullTunnel: boolean;  // ipv4Full, or >=99% IPv4 + full IPv6 (bypass set)
}
function parseIpv4(a: string): bigint | null {
  const parts = a.split(".");
  if (parts.length !== 4 || parts.some(x => !/^\d{1,3}$/.test(x) || Number(x) > 255)) return null;
  return parts.reduce((n, x) => (n << 8n) + BigInt(Number(x)), 0n);
}
function parseIpv6(a: string): bigint | null {
  let addr = a.toLowerCase();
  const v4 = addr.match(/(\d+\.\d+\.\d+\.\d+)$/);
  if (v4) { const n = parseIpv4(v4[1]); if (n === null) return null;
    addr = addr.slice(0, -v4[1].length) + ((n >> 16n).toString(16)) + ":" + ((n & 0xffffn).toString(16)); }
  const halves = addr.split("::");
  if (halves.length > 2) return null;
  const parse = (h: string) => h === "" ? [] : h.split(":").map(x =>
    /^[0-9a-f]{1,4}$/.test(x) ? parseInt(x, 16) : NaN);
  const left = parse(halves[0]), right = halves.length === 2 ? parse(halves[1]) : [];
  if ([...left, ...right].some(Number.isNaN)) return null;
  let groups: number[];
  if (halves.length === 2) {
    if (left.length + right.length > 7) return null;
    groups = [...left, ...Array(8 - left.length - right.length).fill(0), ...right];
  } else { if (left.length !== 8) return null; groups = left; }
  return groups.reduce((n, g) => (n << 16n) + BigInt(g), 0n);
}
function unionCoverage(intervals: [bigint, bigint][], bits: number): number {
  if (!intervals.length) return 0;
  intervals.sort((x, y) => x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : 0);
  let covered = 0n, [start, end] = intervals[0];
  for (const [a, b] of intervals.slice(1)) {
    if (a > end) { covered += end - start; start = a; end = b; }
    else if (b > end) end = b;
  }
  covered += end - start;
  return Number(covered) / 2 ** bits;
}
export function allowedIpsCoverage(allowedIps: string | string[]): AllowedIpsCoverage {
  const list = Array.isArray(allowedIps) ? allowedIps
    : String(allowedIps ?? "").split(",").map(x => x.trim()).filter(Boolean);
  const v4: [bigint, bigint][] = [], v6: [bigint, bigint][] = [];
  for (const entry of list) {
    const slash = entry.lastIndexOf("/");
    if (slash <= 0) continue;
    const addrText = entry.slice(0, slash), prefix = Number(entry.slice(slash + 1));
    const is6 = addrText.includes(":");
    const bits = is6 ? 128 : 32;
    if (!Number.isInteger(prefix) || prefix < 0 || prefix > bits) continue;
    const addr = is6 ? parseIpv6(addrText) : parseIpv4(addrText);
    if (addr === null) continue;
    const size = 1n << BigInt(bits - prefix);
    const start = addr & ~(size - 1n); // mask host bits
    (is6 ? v6 : v4).push([start, start + size]);
  }
  const ipv4Fraction = unionCoverage(v4, 32);
  const ipv6Fraction = unionCoverage(v6, 128);
  const ipv4Full = ipv4Fraction >= 1, ipv6Full = ipv6Fraction >= 1;
  return { ipv4Full, ipv6Full, ipv4Fraction,
    fullTunnel: ipv4Full || (ipv6Full && ipv4Fraction >= 0.99) };
}
export function allowedIpsFromConfig(config: string): string {
  return /^AllowedIPs\s*=\s*(.+)$/mi.exec(String(config ?? ""))?.[1]?.trim() ?? "";
}
export function sanitizeConnectionOptions(raw: unknown): ConnectionOptions {
  const r = (raw && typeof raw === "object") ? raw as Record<string, unknown> : {};
  return {
    tcpFallback: r.tcpFallback === true,
    adBlockDns: r.adBlockDns === true,
    allowLan: r.allowLan === true,
    compatMtu: r.compatMtu === true,
  };
}
export function loadConnectionOptions(): ConnectionOptions {
  try { return sanitizeConnectionOptions(JSON.parse(localStorage.getItem("wicked.connectionOptions") || "null")); }
  catch { return { ...DEFAULT_CONNECTION_OPTIONS }; }
}
// Pure mirror of the in-service rewrite (service/Wicked.Core
// ConnectionOptions.cs) so the transform is unit-testable here.
// 0.0.0.0/0 minus one /32 (the server IP) so wstunnel's own TCP to the
// server is not routed into the tunnel it carries (routing loop).
export function allowedIpsExcluding(ip: string, base?: string): string {
  const toInt = (a: string) => a.split(".").reduce((n, x) => n * 256 + Number(x), 0);
  const toIp = (n: number) => [24, 16, 8, 0].map(sh => Math.floor(n / 2 ** sh) % 256).join(".");
  const target = toInt(ip);
  let nets: [number, number][] = base
    ? base.split(",").map(x => x.trim()).filter(x => x.includes("."))
        .map(x => { const [a, p] = x.split("/"); return [toInt(a), Number(p)] as [number, number]; })
    : [[0, 0]];
  const out: [number, number][] = [];
  for (const [addr, prefix] of nets) {
    const size = 2 ** (32 - prefix);
    if (target < addr || target >= addr + size) { out.push([addr, prefix]); continue; }
    let cur: [number, number] = [addr, prefix];
    while (cur[1] < 32) {
      const half = 2 ** (31 - cur[1]);
      const lower: [number, number] = [cur[0], cur[1] + 1];
      const upper: [number, number] = [cur[0] + half, cur[1] + 1];
      if (target < upper[0]) { out.push(upper); cur = lower; }
      else { out.push(lower); cur = upper; }
    }
  }
  return [...out.map(([a, p]) => `${toIp(a)}/${p}`), "::/1", "8000::/1"].join(", ");
}
export function applyConnectionOptions(config: string, o: ConnectionOptions): string {
  let out = config;
  if (o.adBlockDns) out = out.replace(/^DNS\s*=.*$/mi, `DNS = ${ADBLOCK_DNS.join(", ")}`);
  // TCP mode forces compat MTU: WS/TLS/TCP overhead stalls at 1420.
  if (o.compatMtu || o.tcpFallback) out = out.replace(/^MTU\s*=.*$/mi, `MTU = ${COMPAT_MTU}`);
  if (o.allowLan && !o.tcpFallback)
    out = out.replace(/^AllowedIPs\s*=.*$/mi, `AllowedIPs = ${LAN_BYPASS_ALLOWED_IPS}`);
  if (o.tcpFallback) {
    const ep = /^Endpoint\s*=\s*([0-9.]+):(\d+)/mi.exec(out);
    if (ep) out = out.replace(/^AllowedIPs\s*=.*$/mi,
      `AllowedIPs = ${allowedIpsExcluding(ep[1], o.allowLan ? LAN_BYPASS_ALLOWED_IPS : undefined)}`);
    out = out.replace(/^Endpoint\s*=.*$/mi, `Endpoint = 127.0.0.1:${TCP_FALLBACK_LOCAL_PORT}`);
  }
  return out;
}
export function wstunnelClientArgs(backendHost: string): string[] {
  return ["client", "-L", `udp://127.0.0.1:${TCP_FALLBACK_LOCAL_PORT}:127.0.0.1:51820?timeout_sec=0`,
    "-P", TCP_FALLBACK_PREFIX, `wss://${backendHost}`];
}
