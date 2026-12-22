// v0.3.9: IP-hiding layers — Tor, WARP, I2P, Lokinet, Nym, proxy engines,
// DNSCrypt, and a stack builder. Honest rules: only WireGuard tunnels inside
// Wicked today; Tor/WARP/etc. are official-client detection, config
// generation/validation, and a pinned bundle plan — never faked as connected,
// never resold, and third-party networks are never Wicked locations.
import type { Lang } from "./enhance2";

export type LayerStatus = "tunnels-today" | "official-client" | "config-ready" | "bundle-plan" | "guide";
export interface HideMethod {
  id: string; name: string; kind: string; status: LayerStatus;
  sellable: boolean; // true only for servers John controls
  anonymity: number; // 0-5 design strength, not a measured guarantee
  speedCost: "low" | "medium" | "high" | "very-high";
  hidesIpFrom: string; tos: string; how: string; url: string;
}
export const HIDE_METHODS: HideMethod[] = [
  { id: "wireguard", name: "WireGuard (Wicked own/home)", kind: "vpn", status: "tunnels-today", sellable: true,
    anonymity: 2, speedCost: "low", hidesIpFrom: "websites see the server IP; ISP sees a WireGuard connection",
    tos: "Your server, your rules — sellable only on servers you control.",
    how: "Bundled WireGuard engine, handshake-verified connect (v0.3.2+).", url: "https://www.wireguard.com/" },
  { id: "tor", name: "Tor (bundled official tor.exe)", kind: "anonymity-network", status: "config-ready", sellable: false,
    anonymity: 5, speedCost: "very-high", hidesIpFrom: "websites see a Tor exit; no single relay knows both you and the site",
    tos: "Free and open; running a client is fine. Never sell Tor exits as Wicked locations; respect exit-node policies.",
    how: "Bundled in the EXE (v0.4.0): official Tor Expert Bundle 16.0.4, SHA-256 pinned in CI. Service starts tor.exe client-only, SOCKS5 127.0.0.1:9050, ready only at Bootstrapped 100%.",
    url: "https://www.torproject.org/download/tor/" },
  { id: "warp", name: "Cloudflare WARP (official client)", kind: "vpn-like", status: "official-client", sellable: false,
    anonymity: 1, speedCost: "low", hidesIpFrom: "websites see a Cloudflare IP near you; Cloudflare sees your traffic metadata",
    tos: "Cloudflare terms prohibit providing a VPN/proxy service on its network — personal use in the official app only, no location choice, never resell.",
    how: "Wicked detects the official client (warp-cli status) and can ask it to connect; it never bundles or impersonates WARP.",
    url: "https://one.one.one.one/" },
  { id: "i2p", name: "I2P (official router)", kind: "anonymity-network", status: "official-client", sellable: false,
    anonymity: 5, speedCost: "very-high", hidesIpFrom: "eepsites/peers see I2P destinations, not your IP; clearnet outproxies are scarce",
    tos: "Free/open network; own use. Not a general clearnet VPN and never a sellable location.",
    how: "Detect local router: HTTP proxy 127.0.0.1:4444, SOCKS 127.0.0.1:4447, console 127.0.0.1:7657.",
    url: "https://geti2p.net/" },
  { id: "lokinet", name: "Lokinet (official client)", kind: "anonymity-network", status: "official-client", sellable: false,
    anonymity: 4, speedCost: "high", hidesIpFrom: "sites see a Lokinet exit when one is used; .loki services hide both ends",
    tos: "Free/open; own use via official client. Exits are volunteers — never resell.",
    how: "Official client creates its own TUN; Wicked guides + checks, does not bundle it yet.",
    url: "https://lokinet.org/" },
  { id: "nym", name: "Nym mixnet (official client)", kind: "mixnet", status: "official-client", sellable: false,
    anonymity: 5, speedCost: "very-high", hidesIpFrom: "traffic-analysis resistance via mixing + cover traffic; exit sees requests, not you",
    tos: "NymVPN is a paid third-party service / token network — own account in official app only, never resell.",
    how: "Official NymVPN app or nym-socks5-client; Wicked validates the local SOCKS endpoint you configure.",
    url: "https://nym.com/" },
  { id: "shadowsocks", name: "Shadowsocks (own server)", kind: "proxy-engine", status: "config-ready", sellable: true,
    anonymity: 2, speedCost: "low", hidesIpFrom: "websites see your Shadowsocks server IP; DPI sees encrypted proxy traffic",
    tos: "Open-source protocol; sellable only on servers you run. AEAD ciphers only.",
    how: "ss:// import validated in Methods; engine bundle plan: shadowsocks-rust (Apache-2.0) pinned + signature/hash check.",
    url: "https://shadowsocks.org/" },
  { id: "vless", name: "VLESS + REALITY (own server)", kind: "proxy-engine", status: "config-ready", sellable: true,
    anonymity: 2, speedCost: "low", hidesIpFrom: "websites see your server IP; traffic mimics a real TLS site (REALITY)",
    tos: "Xray-core is MPL-2.0; sellable only on servers you run. security=none imports are refused.",
    how: "vless:// import validated in Methods; engine bundle plan: Xray-core pinned release + hash check.",
    url: "https://xtls.github.io/" },
  { id: "hysteria2", name: "Hysteria2 (own server)", kind: "proxy-engine", status: "config-ready", sellable: true,
    anonymity: 2, speedCost: "low", hidesIpFrom: "websites see your server IP; QUIC-based, fast on lossy links",
    tos: "MIT-licensed; sellable only on servers you run.",
    how: "hysteria2:// import validated; engine bundle plan: official hysteria binary pinned + hash check.",
    url: "https://v2.hysteria.network/" },
  { id: "dnscrypt", name: "DNSCrypt (dnscrypt-proxy)", kind: "dns-privacy", status: "config-ready", sellable: false,
    anonymity: 1, speedCost: "low", hidesIpFrom: "ISP/local network cannot read or spoof DNS; resolver still sees queries",
    tos: "Free/open; public resolvers are donated — own use, pick no-log resolvers, never resell their capacity.",
    how: "Generate dnscrypt-proxy.toml here; run the official binary or use tunnel DNS first (best).",
    url: "https://dnscrypt.info/" },
];
export const methodById = (id: string) => HIDE_METHODS.find(m => m.id === id) ?? null;
export function canSellLayer(id: string): boolean { return methodById(id)?.sellable ?? false; }

// ---- Tor -----------------------------------------------------------------
export interface BridgeCheck { ok: boolean; transport: string | null; errors: string[]; warnings: string[]; }
const BRIDGE_TRANSPORTS = ["obfs4", "snowflake", "webtunnel", "meek_lite", "vanilla"];
export function validateBridgeLine(line: string): BridgeCheck {
  const errors: string[] = [], warnings: string[] = [];
  const s = line.trim().replace(/^Bridge\s+/i, "");
  if (!s) return { ok: false, transport: null, errors: ["empty bridge line"], warnings };
  if (/[;&|`$<>\n\r]/.test(s) || /\b(exec|script|ClientTransportPlugin)\b/i.test(s))
    errors.push("bridge line contains shell/config injection characters — refused");
  const parts = s.split(/\s+/);
  let transport = "vanilla", rest = parts;
  if (BRIDGE_TRANSPORTS.includes(parts[0].toLowerCase())) { transport = parts[0].toLowerCase(); rest = parts.slice(1); }
  else if (/^[a-z0-9_]+$/i.test(parts[0]) && !/^\d+\.\d+\.\d+\.\d+/.test(parts[0]) && !parts[0].includes(":"))
    errors.push(`unknown bridge transport "${parts[0]}" (allowed: ${BRIDGE_TRANSPORTS.join(", ")})`);
  const addr = rest[0] ?? "";
  const m = addr.match(/^(\d{1,3}(?:\.\d{1,3}){3}|\[[0-9a-f:]+\]|[\w.-]+):(\d{1,5})$/i);
  if (!m) errors.push("bridge address must be host:port");
  else if (+m[2] < 1 || +m[2] > 65535) errors.push("bridge port out of range");
  const fp = rest.find(p => /^[0-9A-F]{40}$/i.test(p));
  if (!fp && transport !== "snowflake") warnings.push("no 40-hex bridge fingerprint — get the full line from bridges.torproject.org");
  if (transport === "snowflake") warnings.push("Snowflake is for censored networks; slower than obfs4/webtunnel");
  return { ok: errors.length === 0, transport, errors, warnings };
}
export function validateOnionAddress(addr: string): { ok: boolean; version: number | null; errors: string[] } {
  const s = addr.trim().toLowerCase().replace(/^https?:\/\//, "").split("/")[0];
  if (!s.endsWith(".onion")) return { ok: false, version: null, errors: ["not a .onion address"] };
  const label = s.slice(0, -6);
  if (/^[a-z2-7]{56}$/.test(label)) return { ok: true, version: 3, errors: [] };
  if (/^[a-z2-7]{16}$/.test(label)) return { ok: false, version: 2, errors: ["v2 onion addresses are retired/insecure — use the v3 (56-char) address"] };
  return { ok: false, version: null, errors: ["v3 onion label must be 56 base32 chars (a-z, 2-7)"] };
}
export interface TorOptions { socksPort?: number; dnsPort?: number; bridges?: string[]; exitCountry?: string; }
export function generateTorrc(o: TorOptions = {}): { ok: boolean; torrc: string; errors: string[] } {
  const errors: string[] = [];
  const socks = o.socksPort ?? 9050, dns = o.dnsPort ?? 9053;
  for (const [n, p] of [["SocksPort", socks], ["DNSPort", dns]] as const)
    if (!Number.isInteger(p) || p < 1024 || p > 65535) errors.push(`${n} must be 1024-65535`);
  const bridges = (o.bridges ?? []).map(b => b.trim()).filter(Boolean);
  for (const b of bridges) { const c = validateBridgeLine(b); if (!c.ok) errors.push(...c.errors); }
  if (o.exitCountry && !/^[a-z]{2}$/i.test(o.exitCountry)) errors.push("exit country must be a 2-letter code");
  if (errors.length) return { ok: false, torrc: "", errors };
  const lines = [
    "# Wicked VPN generated torrc — client only, never a relay/exit",
    "ClientOnly 1", `SocksPort 127.0.0.1:${socks}`, `DNSPort 127.0.0.1:${dns}`,
    "AutomapHostsOnResolve 1", "VirtualAddrNetworkIPv4 10.192.0.0/10",
    "AvoidDiskWrites 1", "SafeLogging 1",
  ];
  if (bridges.length) { lines.push("UseBridges 1", ...bridges.map(b => `Bridge ${b.replace(/^Bridge\s+/i, "")}`)); }
  if (o.exitCountry) lines.push(`ExitNodes {${o.exitCountry.toLowerCase()}}`, "StrictNodes 0");
  return { ok: true, torrc: lines.join("\n") + "\n", errors: [] };
}
export const TOR_BUNDLE_PLAN = [
  "Download the official Tor Expert Bundle for Windows from torproject.org (never a mirror).",
  "Verify the Tor Project signature (signing key fingerprint published on torproject.org) and pin the SHA-256 in ci/windows-build.yml, same pattern as bundled WireGuard.",
  "Extract tor.exe + pluggable transports (obfs4/snowflake/webtunnel) into service/tor/ in CI; fail the build on hash/signature mismatch.",
  "Service launches tor.exe with the generated torrc (ClientOnly, SOCKS 127.0.0.1:9050), waits for Bootstrapped 100% in the control log before saying Tor is ready — never fake-connected.",
  "Verify: check.torproject.org through the SOCKS proxy must say Tor is in use; IP pin must move to the exit. Tor is slow by design — label it anonymity, not speed.",
];

// ---- WARP (official client only) -----------------------------------------
export type WarpState = "connected" | "disconnected" | "connecting" | "not-installed" | "unknown";
export function parseWarpStatus(output: string): { state: WarpState; mode: string | null; note: string } {
  const s = (output ?? "").toLowerCase();
  if (/not recognized|no such file|command not found|not installed/.test(s))
    return { state: "not-installed", mode: null, note: "Official Cloudflare WARP app not found — install it from one.one.one.one yourself." };
  const mode = s.match(/mode:\s*([\w-]+)/)?.[1] ?? null;
  if (/status update:\s*connected|warp:\s*on|connected/.test(s) && !/disconnected/.test(s))
    return { state: "connected", mode, note: "WARP official client is connected. Websites see a Cloudflare IP near you; no location choice." };
  if (/connecting/.test(s)) return { state: "connecting", mode, note: "WARP is connecting — wait for Connected before trusting the IP." };
  if (/disconnected|warp:\s*off/.test(s)) return { state: "disconnected", mode, note: "WARP installed but disconnected." };
  return { state: "unknown", mode, note: "Could not read warp-cli status — state is unknown, not faked." };
}
export const WARP_COMMANDS = {
  status: "warp-cli status", connect: "warp-cli connect", disconnect: "warp-cli disconnect",
  note: "Run only against the official Cloudflare client. Wicked never bundles WARP, never resells it, and never lists Cloudflare IPs as Wicked locations (Cloudflare terms).",
};

// ---- Local anonymity endpoints --------------------------------------------
export interface LocalEndpoint { id: string; name: string; host: string; port: number; protocol: string; note: string; }
export const LOCAL_ENDPOINTS: LocalEndpoint[] = [
  { id: "tor-socks", name: "Tor SOCKS5", host: "127.0.0.1", port: 9050, protocol: "socks5", note: "Use socks5h:// so DNS resolves inside Tor (no DNS leak)." },
  { id: "i2p-http", name: "I2P HTTP proxy", host: "127.0.0.1", port: 4444, protocol: "http", note: "Eepsites + outproxy; clearnet is limited/slow." },
  { id: "i2p-socks", name: "I2P SOCKS", host: "127.0.0.1", port: 4447, protocol: "socks5", note: "I2P destinations; not a general VPN." },
  { id: "nym-socks", name: "Nym SOCKS5 client", host: "127.0.0.1", port: 1080, protocol: "socks5", note: "Port depends on your nym-socks5-client config; mixnet = high latency by design." },
  { id: "dnscrypt", name: "DNSCrypt proxy", host: "127.0.0.1", port: 53, protocol: "dns", note: "Point system DNS here only when no tunnel DNS is active." },
];
export function validateSocksUrl(url: string): { ok: boolean; errors: string[]; warnings: string[] } {
  const errors: string[] = [], warnings: string[] = [];
  let u: URL; try { u = new URL(url.trim()); } catch { return { ok: false, errors: ["not a valid URL"], warnings }; }
  if (!["socks5:", "socks5h:", "socks4a:"].includes(u.protocol)) errors.push("must be socks5:// or socks5h://");
  if (u.protocol === "socks5:") warnings.push("socks5:// may resolve DNS locally (leak) — prefer socks5h://");
  if (!u.hostname) errors.push("missing host");
  if (u.username || u.password) warnings.push("credentials in URL — keep them out of screenshots/logs");
  return { ok: errors.length === 0, errors, warnings };
}

// ---- Proxy engine bundle plan ----------------------------------------------
export const ENGINE_PLAN = [
  { id: "shadowsocks-rust", binary: "sslocal", license: "Apache-2.0", source: "github.com/shadowsocks/shadowsocks-rust releases",
    step: "Pin version + SHA-256 in CI, extract sslocal.exe to service/engines/, SOCKS5 inbound on 127.0.0.1, AEAD ciphers only." },
  { id: "xray-core", binary: "xray", license: "MPL-2.0", source: "github.com/XTLS/Xray-core releases",
    step: "Pin version + SHA-256 in CI, extract xray.exe, generate config from validated vless:// (REALITY), SOCKS5 inbound." },
  { id: "hysteria", binary: "hysteria", license: "MIT", source: "github.com/apernet/hysteria releases",
    step: "Pin version + SHA-256 in CI, extract hysteria.exe, client mode with SOCKS5 inbound; QUIC/UDP must be open." },
  { id: "dnscrypt-proxy", binary: "dnscrypt-proxy", license: "ISC", source: "github.com/DNSCrypt/dnscrypt-proxy releases",
    step: "Pin version + SHA-256 in CI, run with generated toml; only when tunnel DNS is not already protecting queries." },
];
export function validateHysteria2Url(url: string): { ok: boolean; errors: string[] } {
  let u: URL; try { u = new URL(url.trim()); } catch { return { ok: false, errors: ["not a valid URL"] }; }
  const errors: string[] = [];
  if (!["hysteria2:", "hy2:"].includes(u.protocol)) errors.push("must start with hysteria2://");
  if (!u.hostname) errors.push("missing server host");
  if (!u.password && !u.username) errors.push("missing auth password");
  if (u.searchParams.get("insecure") === "1") errors.push("insecure=1 disables TLS verification — refused");
  return { ok: errors.length === 0, errors };
}

// ---- DNSCrypt ---------------------------------------------------------------
export function validateDnsStamp(stamp: string): { ok: boolean; errors: string[] } {
  const s = stamp.trim();
  if (!s.startsWith("sdns://")) return { ok: false, errors: ["DNS stamp must start with sdns://"] };
  const body = s.slice(7);
  if (!/^[A-Za-z0-9_-]+={0,2}$/.test(body) || body.length < 20)
    return { ok: false, errors: ["stamp body is not valid base64url or is too short"] };
  return { ok: true, errors: [] };
}
export function generateDnscryptToml(resolvers: string[] = ["quad9-dnscrypt-ip4-filter-pri", "cloudflare"]):
  { ok: boolean; toml: string; errors: string[] } {
  const errors: string[] = [];
  const names = resolvers.map(r => r.trim()).filter(Boolean);
  if (!names.length) errors.push("pick at least one resolver");
  for (const n of names) if (!/^[\w.-]+$/.test(n)) errors.push(`bad resolver name "${n}"`);
  if (errors.length) return { ok: false, toml: "", errors };
  return { ok: true, errors: [], toml: [
    "# Wicked VPN generated dnscrypt-proxy.toml",
    "listen_addresses = ['127.0.0.1:53']",
    `server_names = [${names.map(n => `'${n}'`).join(", ")}]`,
    "ipv4_servers = true", "ipv6_servers = false", "dnscrypt_servers = true", "doh_servers = true",
    "require_dnssec = true", "require_nolog = true", "require_nofilter = false",
    "cache = true", "cache_size = 4096", "timeout = 5000", "",
  ].join("\n") };
}

// ---- Stack builder ------------------------------------------------------------
export interface StackVerdict {
  ok: boolean; layers: string[]; errors: string[]; warnings: string[];
  anonymityEstimate: number; // 0-100 design estimate, labeled not measured
  speedLabel: string; steps: string[]; sellable: boolean;
}
const SPEED_PENALTY: Record<string, number> = { low: 1, medium: 2, high: 4, "very-high": 7 };
export function buildStack(ids: string[]): StackVerdict {
  const errors: string[] = [], warnings: string[] = [], steps: string[] = [];
  const layers = [...new Set(ids.map(s => s.trim().toLowerCase()).filter(Boolean))];
  for (const id of layers) if (!methodById(id)) errors.push(`unknown layer "${id}"`);
  const has = (id: string) => layers.includes(id);
  if (ids.length !== layers.length) errors.push("duplicate layer — stacking the same network twice adds delay, not anonymity");
  if (!layers.length) errors.push("pick at least one layer");
  if (has("warp") && layers.length > 1)
    warnings.push("WARP is a full-tunnel official client: other tunnels fight its routes. Use WARP alone, or Tor Browser on top for onion sites only.");
  if (has("tor") && has("i2p")) warnings.push("Tor + I2P together is very slow and rarely useful — pick one anonymity network per app.");
  if (has("tor") && has("nym")) warnings.push("Tor + Nym mixnet = extreme latency; anonymity does not simply add up.");
  if (has("dnscrypt") && has("wireguard"))
    warnings.push("Tunnel DNS already hides queries from your ISP; DNSCrypt inside is optional belt-and-suspenders.");
  if (has("tor") && !has("wireguard"))
    warnings.push("Tor alone: your ISP can see you use Tor (not what you do). Bridges hide Tor use on censored networks.");
  if (has("wireguard") && has("tor"))
    steps.push("1) Connect Wicked WireGuard first (ISP sees VPN, not Tor). 2) Run Tor over it via SOCKS5h 127.0.0.1:9050. Exit IP = Tor exit. Slow — anonymity mode.");
  else if (has("wireguard")) steps.push("Connect Wicked WireGuard; verify IP pin moved and DNS is inside the tunnel.");
  if (has("warp")) steps.push("Connect the official WARP app; verify with warp-cli status + IP check. No location choice.");
  if (has("i2p")) steps.push("Start the official I2P router; use HTTP proxy 127.0.0.1:4444 for eepsites.");
  if (has("lokinet")) steps.push("Start the official Lokinet client; it manages its own TUN/exit.");
  if (has("nym")) steps.push("Start official NymVPN / nym-socks5-client; expect high latency (mixing).");
  for (const id of ["shadowsocks", "vless", "hysteria2"])
    if (has(id)) steps.push(`${methodById(id)!.name}: connect to your own server with the validated config; engine bundle is planned, config import works today.`);
  if (has("dnscrypt")) steps.push("Run dnscrypt-proxy with the generated toml; point DNS at 127.0.0.1 only outside a tunnel.");
  const anon = layers.reduce((a, id) => a + (methodById(id)?.anonymity ?? 0), 0);
  const anonymityEstimate = Math.min(100, Math.round(anon * 14));
  const penalty = layers.reduce((a, id) => a + (SPEED_PENALTY[methodById(id)?.speedCost ?? "low"]), 0);
  const speedLabel = penalty <= 2 ? "fast" : penalty <= 5 ? "moderate" : penalty <= 9 ? "slow" : "very slow (anonymity mode)";
  const sellable = layers.length > 0 && layers.every(id => canSellLayer(id));
  if (!sellable && layers.length) warnings.push("This stack includes third-party networks — own use only, never sell it as a Wicked location.");
  return { ok: errors.length === 0, layers, errors, warnings, anonymityEstimate, speedLabel, steps, sellable };
}
export const DEFAULT_STACK = ["wireguard"];

// ---- i18n ---------------------------------------------------------------------
const S = {
  en: { title: "IP-hiding layers (Tor · WARP · I2P · more)", stack: "Stack builder",
    honest: "Only WireGuard tunnels inside Wicked today. Tor/WARP/I2P/Nym use their official clients — Wicked detects, configures and verifies, never fakes a connection or resells their networks.",
    bridges: "Tor bridge check", onion: "Onion address check", warp: "WARP status check",
    estimate: "design estimate, not measured", sellable: "sellable (your servers only)", ownUse: "own use only" },
  es: { title: "Capas para ocultar IP (Tor · WARP · I2P · más)", stack: "Constructor de capas",
    honest: "Solo WireGuard crea el túnel dentro de Wicked hoy. Tor/WARP/I2P/Nym usan sus clientes oficiales — Wicked detecta, configura y verifica, nunca finge una conexión ni revende sus redes.",
    bridges: "Revisar puente Tor", onion: "Revisar dirección onion", warp: "Revisar estado WARP",
    estimate: "estimación de diseño, no medida", sellable: "vendible (solo tus servidores)", ownUse: "solo uso propio" },
} as const;
export type LayerKey = keyof typeof S.en;
export function t10(lang: Lang, key: LayerKey): string { return S[lang][key] ?? S.en[key]; }
