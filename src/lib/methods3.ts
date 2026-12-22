// v0.5.5: more connection methods, wired end-to-end — Shadowsocks
// (bundled sslocal), Xray VLESS/VMess/Trojan (bundled xray), Hysteria2
// (bundled hysteria) now actually start from the app via the service
// (proxy-start/status/stop IPC), each exposing a local SOCKS5 (+HTTP)
// proxy. Honest limits: proxy engines are NOT full-device VPNs — only
// apps/browser/system-proxy traffic pointed at the local SOCKS port is
// protected, and "ready" means the local proxy answers a SOCKS5
// greeting; protected only counts after the IP-move health check.
// Secrets are never echoed in summaries/details.
import { parseShadowsocksUri } from "./methods.ts";

export type ProxyKind = "shadowsocks" | "xray" | "hysteria";
export const PROXY_PORTS: Record<ProxyKind, { socks: number; http: number | null }> = {
  shadowsocks: { socks: 1080, http: null },
  xray: { socks: 10808, http: 10810 },
  hysteria: { socks: 10809, http: 10811 },
};
export const proxyAddress = (kind: ProxyKind) => `127.0.0.1:${PROXY_PORTS[kind].socks}`;

const HOST_RE = /^[a-zA-Z0-9]([a-zA-Z0-9.-]{0,251}[a-zA-Z0-9])?$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const b64decode = (s: string) => {
  const norm = s.replace(/-/g, "+").replace(/_/g, "/");
  const pad = norm + "=".repeat((4 - (norm.length % 4)) % 4);
  return atob(pad);
};

// ---- Shadowsocks ss:// (SIP002 + Outline keys) ---------------------------
export interface SsDetailed { ok: boolean; error?: string; method?: string; host?: string; port?: number; password?: string; plugin?: string }
export function parseSsDetailed(uri: string): SsDetailed {
  const t = String(uri ?? "").trim();
  const m = t.match(/^ss:\/\/([^@/?#]+)@([a-zA-Z0-9.-]+):(\d{1,5})(\/[^#]*)?(?:#.*)?$/i);
  if (!m) {
    // Outline sometimes emits ss://base64(method:pass@host:port) legacy form.
    const legacy = t.match(/^ss:\/\/([A-Za-z0-9+/=_-]+)(?:#.*)?$/i);
    if (legacy) {
      try {
        const inner = b64decode(legacy[1]);
        const im = inner.match(/^([^:]+):(.+)@([a-zA-Z0-9.-]+):(\d{1,5})$/);
        if (im) return finishSs(im[1], im[2], im[3], Number(im[4]), undefined);
      } catch { /* fall through */ }
    }
    return { ok: false, error: "Not a valid ss:// URI (expected ss://base64@host:port#name)." };
  }
  let method = "", password = "";
  const userinfo = m[1];
  if (userinfo.includes(":")) { // plain method:password form
    const sep = userinfo.indexOf(":");
    method = decodeURIComponent(userinfo.slice(0, sep));
    password = decodeURIComponent(userinfo.slice(sep + 1));
  } else {
    try {
      const creds = b64decode(userinfo);
      const sep = creds.indexOf(":");
      if (sep <= 0) return { ok: false, error: "ss:// credentials missing method:password." };
      method = creds.slice(0, sep); password = creds.slice(sep + 1);
    } catch { return { ok: false, error: "ss:// credentials are not valid base64." }; }
  }
  const query = m[4]?.includes("?") ? m[4].slice(m[4].indexOf("?") + 1) : "";
  const plugin = new URLSearchParams(query).get("plugin") ?? undefined;
  return finishSs(method, password, m[2], Number(m[3]), plugin);
}
function finishSs(method: string, password: string, host: string, port: number, plugin?: string): SsDetailed {
  const base = parseShadowsocksUri(
    `ss://${btoa(`${method}:x`)}@${host}:${port}`);
  if (!base.ok) return { ok: false, error: base.error };
  if (!password) return { ok: false, error: "ss:// password empty." };
  if (plugin) return { ok: false, error: `ss:// plugin '${plugin.split(";")[0]}' is not bundled — refused instead of silently ignoring it. Use a plain AEAD key or the official Outline client.` };
  return { ok: true, method, host, port, password };
}
/** sslocal config object. Contains the password — for the service only,
 *  never log/echo this. Summary UIs must use parseSsDetailed fields. */
export function buildSsLocalConfig(uri: string) {
  const v = parseSsDetailed(uri);
  if (!v.ok) return { ok: false as const, error: v.error };
  return { ok: true as const, config: {
    server: v.host, server_port: v.port, password: v.password, method: v.method,
    local_address: "127.0.0.1", local_port: PROXY_PORTS.shadowsocks.socks,
    mode: "tcp_and_udp", timeout: 300,
  } };
}

// ---- Xray: vless:// vmess:// trojan:// -----------------------------------
export interface XrayDetailed {
  ok: boolean; error?: string; protocol?: "vless" | "vmess" | "trojan";
  host?: string; port?: number; security?: string; network?: string;
}
interface XrayParts extends XrayDetailed {
  uuid?: string; password?: string; flow?: string; sni?: string; pbk?: string;
  sid?: string; fp?: string; path?: string; hostHeader?: string; serviceName?: string;
  alterId?: number; cipher?: string;
}
export function parseXrayUri(uri: string): XrayParts {
  const t = String(uri ?? "").trim();
  if (/^vmess:\/\//i.test(t)) return parseVmessUri(t);
  const m = t.match(/^(vless|trojan):\/\/([^@]+)@([a-zA-Z0-9.-]+):(\d{1,5})(?:\?([^#]*))?(?:#.*)?$/i);
  if (!m) return { ok: false, error: "Expected vless://uuid@host:port?… or trojan://password@host:port?…" };
  const protocol = m[1].toLowerCase() as "vless" | "trojan";
  const cred = decodeURIComponent(m[2]);
  const host = m[3], port = Number(m[4]);
  if (!HOST_RE.test(host) || port < 1 || port > 65535) return { ok: false, error: "Host/port invalid." };
  const q = new URLSearchParams(m[5] ?? "");
  if (q.get("allowInsecure") === "1" || q.get("insecure") === "1")
    return { ok: false, error: "allowInsecure=1 disables TLS verification — refused." };
  const security = (q.get("security") ?? (protocol === "trojan" ? "tls" : "none")).toLowerCase();
  if (protocol === "vless") {
    if (!UUID_RE.test(cred)) return { ok: false, error: "VLESS credential must be a UUID." };
    if (security === "none")
      return { ok: false, error: "VLESS with security=none sends traffic unencrypted — refused. Use reality or tls." };
    if (security === "reality" && !q.get("pbk"))
      return { ok: false, error: "REALITY link missing pbk (public key) — get a fresh link from your server." };
  }
  if (protocol === "trojan" && cred.length < 8)
    return { ok: false, error: "Trojan password too short (8+)." };
  const network = (q.get("type") ?? "tcp").toLowerCase();
  if (!["tcp", "ws", "grpc", "httpupgrade", "xhttp"].includes(network))
    return { ok: false, error: `Transport '${network}' not wired — use tcp/ws/grpc.` };
  return { ok: true, protocol, host, port, security, network,
    uuid: protocol === "vless" ? cred : undefined,
    password: protocol === "trojan" ? cred : undefined,
    flow: q.get("flow") ?? undefined, sni: q.get("sni") ?? q.get("peer") ?? undefined,
    pbk: q.get("pbk") ?? undefined, sid: q.get("sid") ?? undefined,
    fp: q.get("fp") ?? undefined, path: q.get("path") ?? undefined,
    hostHeader: q.get("host") ?? undefined, serviceName: q.get("serviceName") ?? undefined };
}
function parseVmessUri(t: string): XrayParts {
  let j: any;
  try { j = JSON.parse(b64decode(t.replace(/^vmess:\/\//i, "").split("#")[0])); }
  catch { return { ok: false, error: "vmess:// payload is not base64 JSON." }; }
  const host = String(j.add ?? ""), port = Number(j.port), uuid = String(j.id ?? "");
  if (!HOST_RE.test(host) || !(port >= 1 && port <= 65535)) return { ok: false, error: "VMess host/port invalid." };
  if (!UUID_RE.test(uuid)) return { ok: false, error: "VMess id must be a UUID." };
  const network = String(j.net ?? "tcp").toLowerCase();
  if (!["tcp", "ws", "grpc", "httpupgrade", "xhttp"].includes(network))
    return { ok: false, error: `VMess transport '${network}' not wired — use tcp/ws/grpc.` };
  const security = String(j.tls ?? "").toLowerCase() === "tls" ? "tls" : "none";
  return { ok: true, protocol: "vmess", host, port, security, network, uuid,
    alterId: Number(j.aid ?? 0) || 0, cipher: String(j.scy ?? "auto"),
    sni: j.sni || undefined, path: j.path || undefined,
    hostHeader: j.host || undefined, serviceName: j.path || undefined };
}
/** Xray client config. Contains credentials — service only, never echo. */
export function buildXrayConfig(uri: string) {
  const v = parseXrayUri(uri);
  if (!v.ok) return { ok: false as const, error: v.error };
  const stream: any = { network: v.network, security: v.security };
  if (v.security === "tls") stream.tlsSettings = { serverName: v.sni ?? v.host, fingerprint: v.fp ?? "chrome" };
  if (v.security === "reality") stream.realitySettings = {
    serverName: v.sni ?? v.host, publicKey: v.pbk, shortId: v.sid ?? "", fingerprint: v.fp ?? "chrome" };
  if (v.network === "ws" || v.network === "httpupgrade" || v.network === "xhttp")
    stream[`${v.network}Settings`] = { path: v.path ?? "/", host: v.hostHeader ?? v.sni ?? v.host };
  if (v.network === "grpc") stream.grpcSettings = { serviceName: v.serviceName ?? "" };
  const user: any = v.protocol === "trojan"
    ? { password: v.password }
    : { id: v.uuid, ...(v.protocol === "vless"
        ? { encryption: "none", ...(v.flow ? { flow: v.flow } : {}) }
        : { alterId: v.alterId ?? 0, security: v.cipher ?? "auto" }) };
  const outbound: any = { protocol: v.protocol, tag: "proxy", streamSettings: stream,
    settings: v.protocol === "trojan"
      ? { servers: [{ address: v.host, port: v.port, password: v.password }] }
      : { vnext: [{ address: v.host, port: v.port, users: [user] }] } };
  return { ok: true as const, summary: { protocol: v.protocol, host: v.host, port: v.port, security: v.security, network: v.network },
    config: {
      log: { loglevel: "warning" },
      inbounds: [
        { tag: "socks-in", listen: "127.0.0.1", port: PROXY_PORTS.xray.socks, protocol: "socks", settings: { udp: true } },
        { tag: "http-in", listen: "127.0.0.1", port: PROXY_PORTS.xray.http, protocol: "http" },
      ],
      outbounds: [outbound, { protocol: "freedom", tag: "direct" }],
    } };
}

// ---- Hysteria2 ------------------------------------------------------------
export interface Hy2Detailed { ok: boolean; error?: string; host?: string; port?: number; sni?: string; password?: string; mport?: string }
export function parseHysteria2Detailed(uri: string): Hy2Detailed {
  const m = String(uri ?? "").trim()
    .match(/^(?:hysteria2|hy2):\/\/([^@]+)@([a-zA-Z0-9.-]+):(\d{1,5})(?:\?([^#]*))?(?:#.*)?$/i);
  if (!m) return { ok: false, error: "Expected hysteria2://password@host:port?sni=…" };
  const password = decodeURIComponent(m[1]);
  if (password.length < 8) return { ok: false, error: "Hysteria2 password too short (8+)." };
  const port = Number(m[3]);
  if (!HOST_RE.test(m[2]) || port < 1 || port > 65535) return { ok: false, error: "Host/port invalid." };
  const q = new URLSearchParams(m[4] ?? "");
  if (q.get("insecure") === "1")
    return { ok: false, error: "insecure=1 disables TLS verification — refused. Use a server with a real cert + sni." };
  const mport = q.get("mport") ?? undefined;
  if (mport && !/^\d{1,5}(-\d{1,5})?(,\d{1,5}(-\d{1,5})?)*$/.test(mport))
    return { ok: false, error: "mport (port hopping) must look like 20000-30000." };
  if (q.get("obfs") && q.get("obfs") !== "salamander")
    return { ok: false, error: `Obfuscation '${q.get("obfs")}' not wired — plain or salamander only.` };
  return { ok: true, host: m[2], port, password, sni: q.get("sni") ?? m[2], mport };
}
/** Hysteria2 client YAML. Contains the password — service only. */
export function buildHysteriaYaml(uri: string) {
  const v = parseHysteria2Detailed(uri);
  if (!v.ok) return { ok: false as const, error: v.error };
  const q = new URLSearchParams(String(uri).split("?")[1]?.split("#")[0] ?? "");
  const lines = [
    `server: ${v.host}:${v.mport ?? v.port}`, // mport = port hopping range
    `auth: ${JSON.stringify(v.password)}`,
    "tls:",
    `  sni: ${v.sni}`,
    "  insecure: false",
  ];
  if (q.get("obfs") === "salamander" && q.get("obfs-password"))
    lines.push("obfs:", "  type: salamander", "  salamander:",
      `    password: ${JSON.stringify(q.get("obfs-password"))}`);
  lines.push("socks5:", `  listen: 127.0.0.1:${PROXY_PORTS.hysteria.socks}`,
    "http:", `  listen: 127.0.0.1:${PROXY_PORTS.hysteria.http}`, "");
  return { ok: true as const, summary: { host: v.host, port: v.port, sni: v.sni }, yaml: lines.join("\n") };
}

// ---- Which proxy kind does a pasted link need? ----------------------------
export function proxyKindForUri(uri: string): ProxyKind | null {
  const t = String(uri ?? "").trim().toLowerCase();
  if (t.startsWith("ss://")) return "shadowsocks";
  if (/^(vless|vmess|trojan):\/\//.test(t)) return "xray";
  if (/^(hysteria2|hy2):\/\//.test(t)) return "hysteria";
  return null;
}
export function validateProxyUri(uri: string):
  { ok: boolean; kind: ProxyKind | null; detail: string } {
  const kind = proxyKindForUri(uri);
  if (!kind) return { ok: false, kind: null,
    detail: "Paste an ss://, vless://, vmess://, trojan:// or hysteria2:// link from a server/account you own." };
  if (kind === "shadowsocks") {
    const v = parseSsDetailed(uri);
    return v.ok
      ? { ok: true, kind, detail: `Valid Shadowsocks key → ${v.host}:${v.port} (${v.method}). Start runs bundled sslocal; SOCKS5 ${proxyAddress(kind)}.` }
      : { ok: false, kind, detail: "Refused: " + v.error };
  }
  if (kind === "xray") {
    const v = parseXrayUri(uri);
    return v.ok
      ? { ok: true, kind, detail: `Valid ${v.protocol} link → ${v.host}:${v.port} (${v.security}/${v.network}). Start runs bundled Xray; SOCKS5 ${proxyAddress(kind)}.` }
      : { ok: false, kind, detail: "Refused: " + v.error };
  }
  const v = parseHysteria2Detailed(uri);
  return v.ok
    ? { ok: true, kind, detail: `Valid Hysteria2 link → ${v.host}:${v.port} (sni ${v.sni}). Start runs bundled Hysteria2; SOCKS5 ${proxyAddress(kind)}.` }
    : { ok: false, kind, detail: "Refused: " + v.error };
}

// ---- Methods matrix: what truly works how (test-enforced vs IPC) --------
export type Wiring = "fully-wired" | "official-client" | "guide";
export interface MethodWiring {
  id: string; name: string; wiring: Wiring;
  /** IPC command that must exist in WickedPipeServer.cs for fully-wired. */
  ipc?: string; fullDevice: boolean; note: string;
}
export const METHODS_MATRIX: MethodWiring[] = [
  { id: "wireguard", name: "WireGuard (own/provider .conf)", wiring: "fully-wired", ipc: "connect-wireguard", fullDevice: true,
    note: "Bundled WireGuard; Connected only after real handshake. Kill-switch opt-in OFF default, proof-gated." },
  { id: "home-server", name: "Home server (your PC as exit)", wiring: "fully-wired", ipc: "home-start", fullDevice: true,
    note: "Free/no-card residential exit for your other devices; needs public IP + UDP port-forward, CGNAT breaks it." },
  { id: "openvpn", name: "OpenVPN (.ovpn)", wiring: "fully-wired", ipc: "openvpn-start", fullDevice: true,
    note: "Bundled openvpn.exe + WinTun, script-security 0; ready only on Initialization Sequence Completed." },
  { id: "amneziawg", name: "AmneziaWG (.conf)", wiring: "fully-wired", ipc: "amnezia-start", fullDevice: true,
    note: "Bundled amneziawg tunnel service; ready only with a real nonzero handshake." },
  { id: "ikev2", name: "IKEv2 (Windows native RAS)", wiring: "fully-wired", ipc: "native-connect", fullDevice: true,
    note: "OS engine; connected only if Windows reports Connected. Password via env, never stored/logged." },
  { id: "sstp", name: "SSTP (Windows native RAS)", wiring: "fully-wired", ipc: "native-connect", fullDevice: true,
    note: "TCP 443, OS engine; same proof rule as IKEv2." },
  { id: "tor", name: "Tor (bundled, +bridges)", wiring: "fully-wired", ipc: "tor-start", fullDevice: false,
    note: "Client-only SOCKS5h 127.0.0.1:9050; ready only at Bootstrapped 100%. Not full-device." },
  { id: "shadowsocks", name: "Shadowsocks / Outline key (ss://)", wiring: "fully-wired", ipc: "proxy-start", fullDevice: false,
    note: "Bundled sslocal; local SOCKS5 127.0.0.1:1080. Proxy, not full-device — point apps/system proxy at it." },
  { id: "xray", name: "Xray VLESS/VMess/Trojan", wiring: "fully-wired", ipc: "proxy-start", fullDevice: false,
    note: "Bundled xray; SOCKS5 127.0.0.1:10808 + HTTP 10810. security=none/insecure refused." },
  { id: "hysteria2", name: "Hysteria2", wiring: "fully-wired", ipc: "proxy-start", fullDevice: false,
    note: "Bundled hysteria; SOCKS5 127.0.0.1:10809 + HTTP 10811. insecure=1 refused." },
  { id: "wstunnel", name: "wstunnel relay (own server)", wiring: "fully-wired", ipc: "proxy-start", fullDevice: false,
    note: "Bundled wstunnel 11.1.0 (BSD-3); SOCKS5 127.0.0.1:10812 over wss:// to your server. WireGuard-over-WS path for UDP-blocked networks." },
  { id: "chisel", name: "Chisel relay (own server)", wiring: "fully-wired", ipc: "proxy-start", fullDevice: false,
    note: "Bundled chisel 1.13.1 (MIT); SOCKS5 127.0.0.1:10813 to your chisel server (--socks5)." },
  { id: "dnscrypt", name: "DNSCrypt proxy (encrypted DNS)", wiring: "fully-wired", ipc: "proxy-start", fullDevice: false,
    note: "Bundled dnscrypt-proxy 2.1.22 (ISC); 127.0.0.1:5353 DNSSEC/no-log. DNS only, not a VPN." },
  { id: "warp", name: "Cloudflare WARP / MASQUE", wiring: "official-client", ipc: "warp-connect", fullDevice: true,
    note: "Official warp-cli only (fixed path); Wicked asks it to connect and reads real status back. Own use, never resold, no location choice." },
  { id: "vpnhood", name: "VpnHood (original engine, own server)", wiring: "fully-wired", ipc: "connect", fullDevice: true,
    note: "v0.5.6 finished: key → DPAPI vault → consent connect (no proven kill switch, same model as WireGuard own-tunnel) → VpnHoodClient+WinTun. LGPL-2.1." },
  { id: "tuic", name: "TUIC v5", wiring: "guide", fullDevice: false,
    note: "Link validated + sing-box config export (Settings v0.5.6 panel). GPL engine not bundled; no fake connect." },
  { id: "softether", name: "SoftEther / VPN Gate", wiring: "official-client", fullDevice: true,
    note: "Detect official client + manual .ovpn import (VPN Gate logs warning). Never scraped." },
  { id: "mesh", name: "Tailscale/NetBird/ZeroTier/Headscale exit nodes", wiring: "official-client", fullDevice: true,
    note: "Detect official apps + exit-node guides; your own devices/servers as exits, free-plan limits apply." },
  { id: "providers", name: "Proton/Windscribe/hide.me/Privado/TunnelBear/URnetwork/Psiphon/Lantern/…", wiring: "official-client", fullDevice: true,
    note: "Config import where the provider allows it (WireGuard/OpenVPN), otherwise detect + official app. Own use only, never Wicked locations." },
  { id: "doh-dot", name: "DNS-over-HTTPS / DNS-over-TLS", wiring: "guide", fullDevice: false,
    note: "Encrypts DNS lookups only — not a VPN, IP still visible. Use inside a real tunnel; resolver list in guide." },
  { id: "ipv6-broker", name: "IPv6 tunnel broker (HE.net)", wiring: "guide", fullDevice: false,
    note: "Free IPv6-over-IPv4 for your own network; not anonymity, broker sees traffic. Guide only." },
  { id: "cf-tunnel", name: "Cloudflare Tunnel / Access", wiring: "guide", fullDevice: false,
    note: "Expose your own services inbound; not an outbound VPN exit. Own use; ToS prohibits VPN service on it." },
  { id: "selfhost-relay", name: "frp / rathole / chisel / wstunnel", wiring: "guide", fullDevice: false,
    note: "Self-hosted relays to wrap WireGuard/TCP through restrictive networks; needs your own VPS endpoint." },
  { id: "iodine", name: "iodine (DNS tunnel)", wiring: "guide", fullDevice: false,
    note: "EXPERIMENTAL last resort: very slow, DNS provider sees everything, often against network ToS. Guide + warning only." },
];
export const wiringLabel = (w: Wiring, lang: string) =>
  lang === "es"
    ? { "fully-wired": "Conectado en la app", "official-client": "App oficial", guide: "Guía" }[w]
    : { "fully-wired": "Fully wired in app", "official-client": "Official client", guide: "Guide" }[w];

// ---- Guide-only methods (honest, actionable steps, official links) -------
export const GUIDE_METHODS = [
  { id: "doh-dot", name: "DNS-over-HTTPS / DNS-over-TLS", url: "https://www.cloudflare.com/learning/dns/dns-over-tls/",
    steps: "Windows 11: Settings → Network → DNS → Encrypted only, pick a resolver (Quad9 9.9.9.9 / Cloudflare 1.1.1.1). Encrypts DNS only — your IP is still visible, so pair it with a real tunnel above. Inside WireGuard configs, DNS = 9.9.9.9 keeps lookups in-tunnel." },
  { id: "ipv6-broker", name: "HE.net IPv6 tunnel broker", url: "https://tunnelbroker.net/",
    steps: "Free account → create regular tunnel → run their Windows netsh commands (needs public IPv4 + protocol-41 pass-through; CGNAT breaks it). Gives IPv6 connectivity, NOT privacy — Hurricane Electric sees the traffic." },
  { id: "cf-tunnel", name: "Cloudflare Tunnel / Access", url: "https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/",
    steps: "Install cloudflared on YOUR server, `cloudflared tunnel login/create/route`, put Access policies in front. Great for reaching your own services; it is not an outbound VPN and Cloudflare ToS prohibits running a VPN service on their network." },
  { id: "selfhost-relay", name: "frp / rathole / chisel / wstunnel", url: "https://github.com/erebe/wstunnel",
    steps: "On your VPS run wstunnel server (TCP 443); locally wrap WireGuard UDP through it when UDP is blocked. frp/rathole/chisel do the same for TCP services. Needs a server you control; adds latency — fallback only." },
  { id: "iodine", name: "iodine DNS tunnel (experimental)", url: "https://code.kryo.se/iodine/",
    steps: "⚠️ Last resort: needs a domain you control delegated to your iodined server. Extremely slow, the DNS resolver sees all queries, may violate the network's ToS. Wicked will not automate this." },
  { id: "tuic", name: "TUIC v5 (validate-only)", url: "https://github.com/EAimTY/tuic",
    steps: "Your tuic:// link is validated in the chooser. No TUIC engine is bundled (Xray doesn't speak TUIC) — connect with sing-box or the official TUIC client, then verify IP. No fake connect here." },
] as const;

export const SYSTEM_PROXY_GUIDE =
  "Proxy engines (Shadowsocks/Xray/Hysteria2/Tor) protect only traffic sent to their local SOCKS5 port. " +
  "Per-app: set the app/browser proxy to SOCKS5 127.0.0.1:<port> (use socks5h/DNS-through-proxy if offered). " +
  "Windows-wide: Settings → Network & internet → Proxy → Manual, HTTP proxy 127.0.0.1:<http port> (Xray 10810 / Hysteria2 10811; Shadowsocks has no HTTP port — per-app SOCKS only). " +
  "Turn the Windows proxy OFF again after stopping the engine, or browsing breaks. Verify with the IP-move health check before trusting it.";

const L16 = {
  en: { title: "Proxy engines: Shadowsocks / Xray / Hysteria2 (wired)",
    note: "Paste a link from a server/account YOU own. Start runs the bundled engine in the service; ready = local SOCKS5 answers. Proxy ≠ full-device VPN — see the system-proxy guide. Verify IP moves before trusting.",
    paste: "ss://… / vless://… / vmess://… / trojan://… / hysteria2://…",
    start: "Start engine", stop: "Stop", status: "Status", copySocks: "Copy SOCKS address",
    matrix: "Methods matrix — what actually works how", guides: "Guide-only methods (honest)",
    fullDevice: "full-device", proxyOnly: "proxy only" },
  es: { title: "Motores proxy: Shadowsocks / Xray / Hysteria2 (conectados)",
    note: "Pega un enlace de un servidor/cuenta TUYO. Iniciar ejecuta el motor incluido en el servicio; listo = el SOCKS5 local responde. Proxy ≠ VPN de todo el dispositivo — mira la guía de proxy del sistema. Verifica que la IP se mueva antes de confiar.",
    paste: "ss://… / vless://… / vmess://… / trojan://… / hysteria2://…",
    start: "Iniciar motor", stop: "Detener", status: "Estado", copySocks: "Copiar dirección SOCKS",
    matrix: "Matriz de métodos — qué funciona y cómo", guides: "Métodos solo guía (honesto)",
    fullDevice: "todo el dispositivo", proxyOnly: "solo proxy" },
} as const;
export const t16 = (lang: string, k: keyof typeof L16.en) =>
  (L16 as any)[lang]?.[k] ?? L16.en[k];
