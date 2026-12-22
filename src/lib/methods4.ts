// v0.5.6: keep expanding — more proxy/tunnel connections, wired where
// license-safe + feasible, honest guide/detect for the rest.
// WIRED (bundled pinned, service IPC proxy-start): wstunnel (BSD-3-Clause)
// and chisel (MIT) as SOCKS5 relays to a server YOU own, dnscrypt-proxy
// (ISC) as local encrypted-DNS on 127.0.0.1:5353. NOT bundled: sing-box /
// TUIC client / mihomo (GPL-3.0 — bundling in a sellable app needs GPL
// source-offer compliance + lawyer; instead we export a sing-box config
// for TUIC/Naive and validate links). Brook/GOST/MTProto/L2TP/Yggdrasil/
// Nebula/EasyTier/Dante/3proxy: catalog + guide, never fake-connected.
const HOST_RE = /^[a-zA-Z0-9]([a-zA-Z0-9.-]{0,251}[a-zA-Z0-9])?$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type RelayKind = "wstunnel" | "chisel" | "dnscrypt";
export const RELAY_PORTS: Record<RelayKind, number> = {
  wstunnel: 10812, chisel: 10813, dnscrypt: 5353,
};
export const PINNED_ENGINES_V056 = [
  { id: "wstunnel", version: "11.1.0", license: "BSD-3-Clause",
    file: "wstunnel_11.1.0_windows_amd64.tar.gz",
    sha256: "b271d076fbba92fe3d8c9b7612bf17f4ac905d68614a6c40debd73107883d75e",
    url: "https://github.com/erebe/wstunnel/releases/download/v11.1.0/wstunnel_11.1.0_windows_amd64.tar.gz" },
  { id: "chisel", version: "1.13.1", license: "MIT",
    file: "chisel_1.13.1_windows_amd64.zip",
    sha256: "304e85bf9d095b590f682d695c433e9b0506376cd7bb029155669106f6095d85",
    url: "https://github.com/jpillora/chisel/releases/download/v1.13.1/chisel_1.13.1_windows_amd64.zip" },
  { id: "dnscrypt", version: "2.1.22", license: "ISC",
    file: "dnscrypt-proxy-win64-2.1.22.zip",
    sha256: "6b2146a4e0311c3772147a88d47fc5c0e9d029d497cc551c15a0f1547c013878",
    url: "https://github.com/DNSCrypt/dnscrypt-proxy/releases/download/2.1.22/dnscrypt-proxy-win64-2.1.22.zip" },
] as const;

// ---- wstunnel: wss://host:port[?prefix=...] -> local SOCKS5 -------------
export function parseWstunnelUri(uri: string) {
  const m = String(uri ?? "").trim().match(/^wss:\/\/([a-zA-Z0-9.-]+)(?::(\d{1,5}))?(\/[^\s?#]*)?(?:\?([^#]*))?$/i);
  if (!m) return { ok: false as const, error: "Expected wss://your-server:443 (TLS WebSocket; plain ws:// refused except it leaks the tunnel handshake)." };
  const host = m[1], port = Number(m[2] ?? 443);
  if (!HOST_RE.test(host) || port < 1 || port > 65535) return { ok: false as const, error: "Host/port invalid." };
  const q = new URLSearchParams(m[4] ?? "");
  const prefix = q.get("prefix") ?? undefined;
  if (prefix && !/^[A-Za-z0-9._-]{1,64}$/.test(prefix))
    return { ok: false as const, error: "prefix must be 1-64 letters/digits/._- (it is the wstunnel path prefix / shared secret)." };
  return { ok: true as const, host, port, prefix, url: `wss://${host}:${port}` };
}

// ---- chisel: https://[user:pass@]host:port -> local SOCKS5 --------------
export function parseChiselUri(uri: string) {
  const m = String(uri ?? "").trim()
    .match(/^https:\/\/(?:([^:@/\s]+):([^@/\s]+)@)?([a-zA-Z0-9.-]+)(?::(\d{1,5}))?\/?$/i);
  if (!m) return { ok: false as const, error: "Expected https://[user:password@]your-server:443 (your chisel server must run --socks5; plain http refused)." };
  const host = m[3], port = Number(m[4] ?? 443);
  if (!HOST_RE.test(host) || port < 1 || port > 65535) return { ok: false as const, error: "Host/port invalid." };
  if (m[1] && (m[2]?.length ?? 0) < 8) return { ok: false as const, error: "Chisel password too short (8+)." };
  return { ok: true as const, host, port, user: m[1] ? decodeURIComponent(m[1]) : undefined,
    password: m[2] ? decodeURIComponent(m[2]) : undefined, url: `https://${host}:${port}` };
}

// ---- DNSCrypt: resolver allowlist, local 127.0.0.1:5353 ------------------
export const DNSCRYPT_RESOLVERS = [
  "quad9-dnscrypt-ip4-filter-pri", "cloudflare", "adguard-dns-doh", "mullvad-doh",
] as const;
export function buildDnscryptToml(resolvers: string[] = ["quad9-dnscrypt-ip4-filter-pri", "cloudflare"]) {
  const picked = resolvers.filter(r => (DNSCRYPT_RESOLVERS as readonly string[]).includes(r));
  if (!picked.length) return { ok: false as const, error: "Pick at least one known resolver." };
  const toml = [
    "# Wicked VPN generated dnscrypt-proxy.toml (v0.5.6)",
    `server_names = [${picked.map(r => `'${r}'`).join(", ")}]`,
    `listen_addresses = ['127.0.0.1:${RELAY_PORTS.dnscrypt}']`,
    "ipv4_servers = true", "ipv6_servers = false",
    "dnscrypt_servers = true", "doh_servers = true",
    "require_dnssec = true", "require_nolog = true", "require_nofilter = false",
    "cache = true", "cache_size = 4096",
    "[sources]", "  [sources.'public-resolvers']",
    "  urls = ['https://raw.githubusercontent.com/DNSCrypt/dnscrypt-resolvers/master/v3/public-resolvers.md', 'https://download.dnscrypt.info/resolvers-list/v3/public-resolvers.md']",
    "  cache_file = 'public-resolvers.md'",
    "  minisign_key = 'RWQf6LRCGA9i53mlYecO4IzT51TGPpvWucNSCh1CBM0QTaLn73Y7GFO3'",
    "  refresh_delay = 72", "",
  ].join("\n");
  return { ok: true as const, toml, resolvers: picked };
}
export function validateRelayUri(kind: RelayKind, uri: string) {
  if (kind === "dnscrypt") {
    const v = buildDnscryptToml(uri ? uri.split(",").map(s => s.trim()).filter(Boolean) : undefined);
    return v.ok
      ? { ok: true, detail: `Encrypted DNS on 127.0.0.1:${RELAY_PORTS.dnscrypt} (${v.resolvers.join(", ")}). Point Windows/app DNS there; DNS-only, IP still visible without a tunnel.` }
      : { ok: false, detail: "Refused: " + v.error };
  }
  const v = kind === "wstunnel" ? parseWstunnelUri(uri) : parseChiselUri(uri);
  return v.ok
    ? { ok: true, detail: `Valid ${kind} server → ${(v as any).host}:${(v as any).port}. Start runs bundled ${kind}; SOCKS5 127.0.0.1:${RELAY_PORTS[kind]}. Needs YOUR server running ${kind} — no public relay is bundled.` }
    : { ok: false, detail: "Refused: " + (v as any).error };
}

// ---- TUIC / Naive: validate + sing-box config export (GPL engine not
// bundled; user runs sing-box/official client with this config) ----------
export function parseTuicUri(uri: string) {
  const m = String(uri ?? "").trim()
    .match(/^tuic:\/\/([^:@]+):([^@]+)@([a-zA-Z0-9.-]+):(\d{1,5})(?:\?([^#]*))?(?:#.*)?$/i);
  if (!m) return { ok: false as const, error: "Expected tuic://uuid:password@host:port?sni=…" };
  const q = new URLSearchParams(m[5] ?? "");
  if (q.get("allow_insecure") === "1" || q.get("insecure") === "1")
    return { ok: false as const, error: "allow_insecure disables TLS verification — refused." };
  if (!UUID_RE.test(m[1])) return { ok: false as const, error: "TUIC credential must start with a UUID." };
  const port = Number(m[4]);
  if (!HOST_RE.test(m[3]) || port < 1 || port > 65535) return { ok: false as const, error: "Host/port invalid." };
  return { ok: true as const, uuid: m[1], password: decodeURIComponent(m[2]),
    host: m[3], port, sni: q.get("sni") ?? m[3],
    congestion: q.get("congestion_control") ?? "bbr", alpn: q.get("alpn") ?? "h3" };
}
export function buildSingBoxTuicConfig(uri: string) {
  const v = parseTuicUri(uri);
  if (!v.ok) return { ok: false as const, error: v.error };
  return { ok: true as const, summary: { host: v.host, port: v.port, sni: v.sni },
    config: {
      log: { level: "warn" },
      inbounds: [{ type: "socks", tag: "socks-in", listen: "127.0.0.1", listen_port: 10814 }],
      outbounds: [{ type: "tuic", tag: "proxy", server: v.host, server_port: v.port,
        uuid: v.uuid, password: v.password, congestion_control: v.congestion,
        tls: { enabled: true, server_name: v.sni, alpn: [v.alpn] } }],
    } };
}
export function parseNaiveUri(uri: string) {
  const m = String(uri ?? "").trim()
    .match(/^naive\+https:\/\/([^:@/\s]+):([^@/\s]+)@([a-zA-Z0-9.-]+)(?::(\d{1,5}))?\/?$/i);
  if (!m) return { ok: false as const, error: "Expected naive+https://user:password@host:443" };
  const port = Number(m[4] ?? 443);
  if (!HOST_RE.test(m[3]) || port < 1 || port > 65535) return { ok: false as const, error: "Host/port invalid." };
  return { ok: true as const, host: m[3], port, user: decodeURIComponent(m[1]) };
}

// ---- Expanded catalog: every proxy/tunnel type, honest wiring -----------
export interface ExpandEntry {
  id: string; name: string; kind: "proxy" | "tunnel" | "dns" | "mesh";
  wiring: "fully-wired" | "official-client" | "guide"; license: string;
  url: string; note: string;
}
export const EXPAND_CATALOG: ExpandEntry[] = [
  { id: "wstunnel", name: "wstunnel (WireGuard/TCP over WebSocket TLS)", kind: "tunnel", wiring: "fully-wired", license: "BSD-3-Clause", url: "https://github.com/erebe/wstunnel", note: "Bundled; SOCKS5 127.0.0.1:10812 to YOUR wstunnel server. Beats UDP-blocked networks." },
  { id: "chisel", name: "Chisel (SSH over HTTP/WebSocket)", kind: "tunnel", wiring: "fully-wired", license: "MIT", url: "https://github.com/jpillora/chisel", note: "Bundled; SOCKS5 127.0.0.1:10813 to YOUR chisel server (--socks5)." },
  { id: "dnscrypt", name: "DNSCrypt proxy (encrypted DNS)", kind: "dns", wiring: "fully-wired", license: "ISC", url: "https://dnscrypt.info/", note: "Bundled; 127.0.0.1:5353, DNSSEC+no-log resolvers. DNS only, not a VPN." },
  { id: "socks-http", name: "SOCKS4/4a/5 + HTTP/HTTPS CONNECT proxies", kind: "proxy", wiring: "guide", license: "—", url: "https://curl.se/docs/manpage.html", note: "Use as app/system proxy or chain in Xray/sing-box; a bare proxy you don't own can see/log traffic — own/trusted only." },
  { id: "ss2022", name: "Shadowsocks 2022 (AEAD-2022)", kind: "proxy", wiring: "fully-wired", license: "GPL-3.0 (sslocal, separate binary)", url: "https://github.com/shadowsocks/shadowsocks-rust", note: "2022-blake3 methods accepted by bundled sslocal since v0.5.5." },
  { id: "ssr", name: "ShadowsocksR", kind: "proxy", wiring: "guide", license: "GPL-3.0", url: "https://github.com/shadowsocksrr/shadowsocks-rust", note: "Legacy/obfuscation forks; prefer Shadowsocks 2022 + plugin or Xray. Not bundled." },
  { id: "tuic", name: "TUIC v5 (QUIC)", kind: "proxy", wiring: "guide", license: "GPL-3.0 (sing-box/TUIC)", url: "https://github.com/EAimTY/tuic", note: "Link validated + sing-box config export in-app; GPL engine not bundled in sellable build without compliance review." },
  { id: "hysteria1", name: "Hysteria v1", kind: "proxy", wiring: "guide", license: "MIT", url: "https://github.com/apernet/hysteria", note: "Superseded by Hysteria2 (bundled, port-hopping now supported); v1 servers: migrate." },
  { id: "naive", name: "NaiveProxy (HTTP/2 CONNECT)", kind: "proxy", wiring: "guide", license: "BSD-3-Clause (Chromium fork)", url: "https://github.com/klzgrad/naiveproxy", note: "Link validated; run official naive/sing-box client. Padding looks like Chrome traffic." },
  { id: "brook", name: "Brook", kind: "proxy", wiring: "guide", license: "GPL-3.0", url: "https://github.com/txthinking/brook", note: "ws/wss/quic modes; GPL, not bundled. Own server only." },
  { id: "gost", name: "GOST", kind: "proxy", wiring: "guide", license: "MIT", url: "https://github.com/go-gost/gost", note: "Multi-protocol relay/chain; candidate to bundle next (MIT). Guide for now." },
  { id: "singbox", name: "sing-box unified engine", kind: "proxy", wiring: "guide", license: "GPL-3.0-or-later + name clause", url: "https://sing-box.sagernet.org/", note: "Speaks TUIC/Naive/AnyTLS/ShadowTLS + TUN. Not bundled until GPL source-offer compliance is lawyer-reviewed; config export provided." },
  { id: "mtproto", name: "MTProto proxy (Telegram only)", kind: "proxy", wiring: "guide", license: "—", url: "https://core.telegram.org/proxy", note: "Telegram-only, not a VPN; fake-TLS secrets from servers you trust." },
  { id: "dante-3proxy", name: "Dante / 3proxy (self-host SOCKS)", kind: "proxy", wiring: "guide", license: "BSD / GPL", url: "https://github.com/z3APA3A/3proxy", note: "Run your own SOCKS5 on a VPS/home; auth + firewall it or strangers will abuse it." },
  { id: "l2tp", name: "L2TP/IPsec", kind: "tunnel", wiring: "guide", license: "OS built-in", url: "https://learn.microsoft.com/windows-server/remote/remote-access/vpn/vpn-technologies", note: "⚠️ Legacy, slower, often blocked; prefer IKEv2/WireGuard. Windows native if a provider forces it." },
  { id: "quic-tunnels", name: "QUIC tunnels (MASQUE / Hysteria2 / TUIC / AmneziaWG)", kind: "tunnel", wiring: "fully-wired", license: "various", url: "https://datatracker.ietf.org/wg/masque/about/", note: "WARP=MASQUE official client; Hysteria2 bundled; TUIC export; AmneziaWG bundled." },
  { id: "wg-obfuscation", name: "WireGuard over TCP/WS/QUIC obfuscation", kind: "tunnel", wiring: "fully-wired", license: "BSD/MIT relays", url: "https://github.com/erebe/wstunnel", note: "Wrap WG UDP through wstunnel/chisel to your server when UDP is blocked; AmneziaWG junk packets built-in." },
  { id: "yggdrasil", name: "Yggdrasil (mesh IPv6)", kind: "mesh", wiring: "official-client", license: "LGPL-3.0", url: "https://yggdrasil-network.github.io/", note: "Encrypted mesh overlay, not an internet exit by itself." },
  { id: "nebula", name: "Nebula (Slack mesh)", kind: "mesh", wiring: "official-client", license: "MIT", url: "https://github.com/slackhq/nebula", note: "Your own lighthouse + certs; private network, exit only via your node." },
  { id: "easytier", name: "EasyTier (mesh VPN)", kind: "mesh", wiring: "official-client", license: "LGPL-3.0", url: "https://github.com/EasyTier/EasyTier", note: "P2P mesh with public nodes; own nodes preferred, public relays see metadata." },
  { id: "snowflake-webtunnel", name: "Tor Snowflake / WebTunnel bridges", kind: "tunnel", wiring: "fully-wired", license: "BSD (Tor)", url: "https://bridges.torproject.org/", note: "Pluggable transports bundled with Tor Expert Bundle; paste bridge lines in Layers." },
];

// ---- Failover chain: OFF by default, switch only on proven failure ------
export interface HealthSample { id: string; ok: boolean; latencyMs?: number }
export function nextFailover(chain: string[], samples: HealthSample[],
  opts: { enabled: boolean; currentId: string; failuresNeeded?: number; failureStreak?: number }) {
  if (!opts.enabled) return { switchTo: null as string | null, reason: "auto-failover OFF (default)" };
  const cur = samples.find(s => s.id === opts.currentId);
  if (cur?.ok) return { switchTo: null, reason: "current healthy" };
  if ((opts.failureStreak ?? 0) < (opts.failuresNeeded ?? 3))
    return { switchTo: null, reason: "waiting for failure streak (anti-flap)" };
  const idx = chain.indexOf(opts.currentId);
  const ordered = [...chain.slice(idx + 1), ...chain.slice(0, idx)];
  const next = ordered.find(id => samples.find(s => s.id === id)?.ok);
  return next
    ? { switchTo: next, reason: `current failed ${opts.failureStreak}x; next healthy in chain` }
    : { switchTo: null, reason: "no healthy fallback — staying put, not faking" };
}

// ---- Real measurements only: throughput / captive / MTU / IPv6 ----------
export const throughputMbps = (bytes: number, ms: number) =>
  ms > 0 && bytes >= 0 ? Math.round((bytes * 8) / (ms / 1000) / 1e6 * 10) / 10 : null;
export function classifyCaptivePortal(status: number, body: string) {
  if (status === 204) return "open";
  if (status >= 300 && status < 400) return "captive-portal (redirect)";
  if (/captive|login|sign in|portal/i.test(body ?? "")) return "captive-portal (login page)";
  return "unknown — check manually";
}
export const MTU_PROBE_SIZES = [1500, 1492, 1460, 1420, 1400, 1380, 1360, 1280] as const;
export function pickMtu(results: { size: number; ok: boolean }[]) {
  const ok = results.filter(r => r.ok).map(r => r.size);
  if (!ok.length) return { mtu: null as number | null, note: "No probe passed — network blocks ICMP DF or is down; keep 1280 safe default for tunnels." };
  const mtu = Math.max(...ok);
  return { mtu, note: `Largest passing probe ${mtu}; WireGuard MTU ≈ ${mtu - 80} (overhead). Re-probe on each network.` };
}
export function ipv6LeakVerdict(v4Moved: boolean | null, v6Present: boolean | null, v6Moved: boolean | null) {
  if (v4Moved === null || v6Present === null) return "unknown — run IP check first";
  if (!v4Moved) return "not protected (IPv4 did not move)";
  if (v6Present && !v6Moved) return "IPv6 LEAK — v4 moved but v6 still shows real address; disable v6 or use full-tunnel v6 config";
  return "protected (v4 moved, no v6 leak seen)";
}

const L17 = {
  en: { title: "More connections: wstunnel / chisel / DNSCrypt (wired) + TUIC export",
    note: "Relays to a server YOU own (no public relay bundled). Start runs the bundled engine; SOCKS5 wstunnel 10812 / chisel 10813, encrypted DNS 127.0.0.1:5353. TUIC/Naive: validated + sing-box config export (GPL engine not bundled). Verify IP moves before trusting.",
    start: "Start", stop: "Stop", status: "Status", exportTuic: "Export sing-box TUIC config",
    catalog: "Every proxy/tunnel type — honest wiring", failover: "Auto-failover chain (OFF by default)",
    tools: "Measured tools: throughput / captive portal / MTU / IPv6 leak" },
  es: { title: "Más conexiones: wstunnel / chisel / DNSCrypt (conectados) + exportar TUIC",
    note: "Relés a un servidor TUYO (sin relé público incluido). Iniciar ejecuta el motor incluido; SOCKS5 wstunnel 10812 / chisel 10813, DNS cifrado 127.0.0.1:5353. TUIC/Naive: validado + exportar config sing-box (motor GPL no incluido). Verifica que la IP se mueva antes de confiar.",
    start: "Iniciar", stop: "Detener", status: "Estado", exportTuic: "Exportar config TUIC sing-box",
    catalog: "Cada tipo de proxy/túnel — estado honesto", failover: "Cadena de respaldo automática (APAGADA por defecto)",
    tools: "Herramientas medidas: velocidad / portal cautivo / MTU / fuga IPv6" },
} as const;
export const t17 = (lang: string, k: keyof typeof L17.en) =>
  (L17 as any)[lang]?.[k] ?? L17.en[k];
