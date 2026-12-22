// v0.4.2: more connection methods — Tor bridges UI data, WARP official-cli
// connect/disconnect, Psiphon/Lantern detection, Snowflake, and pinned
// Shadowsocks/Xray/Hysteria engine bundling. Honest rules unchanged:
// third-party networks are own-use only, never sellable, never Wicked
// locations; an engine binary being bundled is not a tunnel until a real
// server config + handshake proves it.
import { validateBridgeLine } from "./layers.ts";

export interface EnginePin {
  id: string; name: string; version: string; license: string;
  url: string; sha256: string; bundleFiles: string[]; socksPort: number;
  configKind: string; note: string;
}
// Versions + SHA-256 pinned 2026-12-22 from official GitHub releases;
// CI fails the build on any mismatch (same pattern as WireGuard/Tor).
export const ENGINE_PINS: EnginePin[] = [
  { id: "shadowsocks", name: "Shadowsocks (shadowsocks-rust sslocal)", version: "v1.25.0",
    license: "Apache-2.0",
    url: "https://github.com/shadowsocks/shadowsocks-rust/releases/download/v1.25.0/shadowsocks-v1.25.0.x86_64-pc-windows-msvc.zip",
    sha256: "882151ea5c52941d4a3360ebd12c74c6d6bd1b599596089ef1811b379c705666",
    bundleFiles: ["sslocal.exe"], socksPort: 1080, configKind: "ss:// AEAD link (validated, password never echoed)",
    note: "Client only (sslocal). Needs your own/own-account Shadowsocks server; no free public servers are bundled or scraped." },
  { id: "xray", name: "Xray-core (VLESS+REALITY / VMess / Trojan)", version: "v26.11.9",
    license: "MPL-2.0",
    url: "https://github.com/XTLS/Xray-core/releases/download/v26.11.9/Xray-windows-64.zip",
    sha256: "1262522266337b824f07beb8e1375786b437683b3890105469088f8e17e0a69d",
    bundleFiles: ["xray.exe", "geoip.dat", "geosite.dat"], socksPort: 10808, configKind: "vless:// link (security=none refused)",
    note: "Strong censorship resistance with REALITY. Needs a server you control or an account you own; never a Wicked location unless John runs the server." },
  { id: "hysteria", name: "Hysteria2 (QUIC/UDP, fast on lossy links)", version: "app/v2.14.1",
    license: "MIT",
    url: "https://github.com/apernet/hysteria/releases/download/app%2Fv2.14.1/hysteria-windows-amd64.exe",
    sha256: "e7548e893a8af8e50126595795641201433ba820907ba63e8fd931899b39b84a",
    bundleFiles: ["hysteria.exe"], socksPort: 10809, configKind: "hysteria2:// link / client YAML (insecure=1 refused)",
    note: "Very fast UDP transport. Needs your own Hysteria2 server; bandwidth claims only count after a real speed test." },
];
export const engineById = (id: string) => ENGINE_PINS.find(e => e.id === id) ?? null;

// ---- Tor bridges (multi-line UI) ----------------------------------------
export const BRIDGE_PRESETS = [
  { id: "snowflake", name: "Snowflake (volunteer WebRTC bridges)",
    how: "Best first try on censored networks. Get a snowflake line from bridges.torproject.org (or Tor Browser built-in), paste below, Start Tor with bridges. Slow but hard to block.",
    url: "https://bridges.torproject.org/" },
  { id: "webtunnel", name: "WebTunnel (Tor disguised as HTTPS)",
    how: "Looks like normal HTTPS traffic. Request webtunnel lines at bridges.torproject.org yourself — Wicked never scrapes bridge lists (that would burn them).",
    url: "https://bridges.torproject.org/" },
  { id: "obfs4", name: "obfs4 (scrambled Tor traffic)",
    how: "Classic pluggable transport. Paste full obfs4 lines (with cert= and iat-mode=) from bridges.torproject.org.",
    url: "https://bridges.torproject.org/" },
  { id: "meek_lite", name: "meek_lite (domain-fronting style)",
    how: "Slow last resort that rides large CDNs. Paste a full meek_lite line if Tor gives you one.",
    url: "https://bridges.torproject.org/" },
] as const;

export interface BridgesCheck { ok: boolean; lines: string[]; transports: string[]; errors: string[]; warnings: string[]; }
export function validateBridgeLines(text: string): BridgesCheck {
  const raw = (text ?? "").split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  const errors: string[] = [], warnings: string[] = [], lines: string[] = [], transports: string[] = [];
  if (!raw.length) errors.push("no bridge lines — paste at least one, or Start Tor without bridges");
  if (raw.length > 10) errors.push("too many bridge lines (max 10)");
  for (const line of raw.slice(0, 10)) {
    const c = validateBridgeLine(line);
    if (!c.ok) { errors.push(...c.errors); continue; }
    warnings.push(...c.warnings);
    lines.push(line.replace(/^Bridge\s+/i, ""));
    if (c.transport && !transports.includes(c.transport)) transports.push(c.transport);
  }
  return { ok: errors.length === 0 && lines.length > 0, lines, transports, errors, warnings };
}
// ClientTransportPlugin lines point at the bundled pluggable_transports
// (lyrebird = obfs4/webtunnel/meek, snowflake-client = snowflake).
export function bridgePluginLines(transports: string[], transportsDir = "pluggable_transports"): string[] {
  const out: string[] = [];
  const lyrebird = transports.filter(t => ["obfs4", "webtunnel", "meek_lite"].includes(t));
  if (lyrebird.length) out.push(`ClientTransportPlugin ${lyrebird.join(",")} exec ${transportsDir}/lyrebird.exe`);
  if (transports.includes("snowflake")) out.push(`ClientTransportPlugin snowflake exec ${transportsDir}/snowflake-client.exe`);
  return out;
}

// ---- WARP official-cli actions -------------------------------------------
export const WARP_ACTIONS = {
  status: "warp-cli status", connect: "warp-cli connect", disconnect: "warp-cli disconnect",
  note: "Wicked only asks the OFFICIAL Cloudflare client (fixed Program Files path, never PATH). " +
    "Cloudflare terms prohibit providing a VPN service on its network: own use only, no location choice, never resold, never a Wicked location.",
} as const;
export function parseWarpActionResult(detail: string): { state: string; proven: boolean; note: string } {
  const s = (detail ?? "").trim().toLowerCase();
  if (s === "not-installed") return { state: s, proven: false, note: "Official WARP app not installed — install it from Cloudflare, Wicked never bundles it." };
  if (["connected", "disconnected", "connecting"].includes(s))
    return { state: s, proven: s === "connected", note: s === "connected" ? "warp-cli reports Connected. Verify with Check my IP — pin should move to Cloudflare." : `warp-cli reports ${s}.` };
  return { state: "unknown", proven: false, note: "Could not read warp-cli result — state unknown, not faked." };
}

// ---- Psiphon / Lantern detection (official apps only) --------------------
// v0.5.4: detection for every official-app path in the chooser. Fixed
// Program Files paths only (never PATH); not-found can mean portable/
// per-user install — the UI says so, it never claims "not installed" as fact.
const detectNote = (name: string) =>
  `Official ${name} app only — detection checks fixed install paths; Wicked never bundles, drives, or resells it. Own use only.`;
export const DETECTABLE_APPS = [
  { id: "psiphon", name: "Psiphon", url: "https://psiphon.ca/",
    note: "Free, no account, official app only. Detection checks fixed install paths; Wicked never bundles, drives, or resells Psiphon. Own use on censored networks; provider can see traffic metadata — not a no-logs VPN." },
  { id: "lantern", name: "Lantern", url: "https://lantern.io/",
    note: "Free tier official app only, data-capped. Detection checks fixed install paths; never bundled/driven/resold by Wicked. Own use only." },
  { id: "proton", name: "Proton VPN", url: "https://account.protonvpn.com/downloads", note: detectNote("Proton VPN") },
  { id: "windscribe", name: "Windscribe", url: "https://windscribe.com/", note: detectNote("Windscribe") },
  { id: "tunnelbear", name: "TunnelBear", url: "https://www.tunnelbear.com/", note: detectNote("TunnelBear") },
  { id: "privado", name: "PrivadoVPN", url: "https://privadovpn.com/", note: detectNote("PrivadoVPN") },
  { id: "amnezia", name: "AmneziaVPN", url: "https://amnezia.org/", note: detectNote("AmneziaVPN") },
  { id: "urnetwork", name: "URnetwork", url: "https://ur.io/", note: detectNote("URnetwork") },
  { id: "outline", name: "Outline", url: "https://getoutline.org/", note: detectNote("Outline") },
  { id: "tailscale", name: "Tailscale", url: "https://tailscale.com/", note: detectNote("Tailscale") },
  { id: "netbird", name: "NetBird", url: "https://netbird.io/", note: detectNote("NetBird") },
  { id: "zerotier", name: "ZeroTier", url: "https://www.zerotier.com/", note: detectNote("ZeroTier") },
  { id: "softether", name: "SoftEther VPN Client", url: "https://www.softether.org/", note: detectNote("SoftEther") },
  { id: "i2p", name: "I2P", url: "https://geti2p.net/", note: detectNote("I2P") },
] as const;
export function parseAppsDetect(detail: string): { id: string; installed: boolean }[] {
  // Service detail format: "psiphon:installed,lantern:not-found" (no paths/user data).
  return DETECTABLE_APPS.map(a => ({
    id: a.id,
    installed: (detail ?? "").split(",").some(p => p.trim() === `${a.id}:installed`),
  }));
}
export function parseEnginesStatus(detail: string): { id: string; bundled: boolean }[] {
  return ENGINE_PINS.map(e => ({
    id: e.id,
    bundled: (detail ?? "").split(",").some(p => p.trim() === `${e.id}:bundled`),
  }));
}

const L12 = {
  en: { title: "More methods: bridges, WARP, engines", bridges: "Tor bridges (one per line)",
    startBridges: "Start Tor with bridges", warpConnect: "Connect WARP (official app)",
    warpDisconnect: "Disconnect WARP", detectApps: "Detect Psiphon / Lantern",
    engines: "Bundled engines (pinned)", checkEngines: "Check bundled engines",
    honest: "Bundled engine ≠ tunnel: each needs a server config you own + a real handshake/IP check. Third-party free networks are own-use only, never sold." },
  es: { title: "Más métodos: puentes, WARP, motores", bridges: "Puentes Tor (uno por línea)",
    startBridges: "Iniciar Tor con puentes", warpConnect: "Conectar WARP (app oficial)",
    warpDisconnect: "Desconectar WARP", detectApps: "Detectar Psiphon / Lantern",
    engines: "Motores incluidos (fijados)", checkEngines: "Revisar motores incluidos",
    honest: "Motor incluido ≠ túnel: cada uno necesita un servidor tuyo + handshake real y revisión de IP. Redes gratis de terceros: solo uso propio, nunca se venden." },
} as const;
export type Lang12 = keyof typeof L12;
export const t12 = (lang: Lang12, key: keyof typeof L12.en) => L12[lang][key];
