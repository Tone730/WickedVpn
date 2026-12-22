// v0.4.0: more free tunnel sources + protection hardening score.
// Honest rules unchanged: third-party free networks are own-use only,
// never sellable, never Wicked locations. Sellable = servers John controls.
import type { Lang } from "./enhance2";

export interface FreeSource {
  id: string; name: string; kind: string;
  tunnelsInWicked: boolean; // real tunnel inside Wicked today
  officialClientOnly: boolean;
  sellable: boolean; cardRequired: boolean; accountRequired: boolean;
  catchNote: string; url: string;
}
export const FREE_TUNNEL_SOURCES: FreeSource[] = [
  { id: "psiphon", name: "Psiphon (official app)", kind: "circumvention", tunnelsInWicked: false, officialClientOnly: true,
    sellable: false, cardRequired: false, accountRequired: false,
    catchNote: "Open-source circumvention network, free, no account. Official app only; speeds/locations are theirs, never resell.",
    url: "https://psiphon.ca/" },
  { id: "lantern", name: "Lantern (official app)", kind: "circumvention", tunnelsInWicked: false, officialClientOnly: true,
    sellable: false, cardRequired: false, accountRequired: false,
    catchNote: "Free tier is data/speed capped and pushes Pro. Official app only, own use.",
    url: "https://lantern.io/" },
  { id: "snowflake", name: "Tor Snowflake bridges", kind: "tor-bridge", tunnelsInWicked: false, officialClientOnly: false,
    sellable: false, cardRequired: false, accountRequired: false,
    catchNote: "Volunteer WebRTC bridges into Tor for censored networks; slow. Bridge lines validated in Layers; bundled tor.exe runs them.",
    url: "https://snowflake.torproject.org/" },
  { id: "webtunnel", name: "Tor WebTunnel bridges", kind: "tor-bridge", tunnelsInWicked: false, officialClientOnly: false,
    sellable: false, cardRequired: false, accountRequired: false,
    catchNote: "Tor disguised as HTTPS. Get lines from bridges.torproject.org yourself; Wicked never scrapes bridge lists.",
    url: "https://bridges.torproject.org/" },
  { id: "softether-own", name: "SoftEther VPN Server (own server)", kind: "self-host", tunnelsInWicked: false, officialClientOnly: false,
    sellable: true, cardRequired: false, accountRequired: false,
    catchNote: "Apache-2.0 multi-protocol server (L2TP/OpenVPN/SSTP). Sellable only on servers you run; client engine not bundled yet.",
    url: "https://www.softether.org/" },
  { id: "firezone", name: "Firezone (own server)", kind: "self-host", tunnelsInWicked: false, officialClientOnly: false,
    sellable: true, cardRequired: false, accountRequired: false,
    catchNote: "WireGuard-based remote access you self-host. Your server = sellable; their cloud is a paid third party.",
    url: "https://www.firezone.dev/" },
  { id: "netbird-cloud", name: "NetBird Cloud free tier", kind: "mesh", tunnelsInWicked: false, officialClientOnly: true,
    sellable: false, cardRequired: false, accountRequired: true,
    catchNote: "Free mesh for personal use; exit node = your own machine's IP. Non-commercial limits; never resell their cloud.",
    url: "https://netbird.io/" },
  { id: "twingate-free", name: "Twingate free tier", kind: "mesh", tunnelsInWicked: false, officialClientOnly: true,
    sellable: false, cardRequired: false, accountRequired: true,
    catchNote: "Zero-trust access to your own resources, free for small teams. Not a public-location VPN.",
    url: "https://www.twingate.com/" },
  { id: "openvpn-cloud", name: "OpenVPN Cloud free connections", kind: "mesh", tunnelsInWicked: false, officialClientOnly: false,
    sellable: false, cardRequired: false, accountRequired: true,
    catchNote: "A few free connections on their cloud; .ovpn import is validated in Methods. Their network, own use only.",
    url: "https://openvpn.net/cloud-vpn/" },
  { id: "chisel-own", name: "Chisel tunnel (own server)", kind: "self-host", tunnelsInWicked: false, officialClientOnly: false,
    sellable: true, cardRequired: false, accountRequired: false,
    catchNote: "MIT TCP/UDP-over-HTTP tunnel to a server you run; beats some firewalls/CGNAT. Your server = sellable.",
    url: "https://github.com/jpillora/chisel" },
  { id: "wstunnel-own", name: "wstunnel (own server)", kind: "self-host", tunnelsInWicked: false, officialClientOnly: false,
    sellable: true, cardRequired: false, accountRequired: false,
    catchNote: "WireGuard-over-WebSocket to your own server when UDP is blocked. Slower than raw UDP; your server = sellable.",
    url: "https://github.com/erebe/wstunnel" },
  { id: "iodine-own", name: "iodine DNS tunnel (own server)", kind: "self-host", tunnelsInWicked: false, officialClientOnly: false,
    sellable: true, cardRequired: false, accountRequired: false,
    catchNote: "Last-resort IP-over-DNS to your own authoritative server. Very slow, needs a domain you control; never abuse public resolvers.",
    url: "https://code.kryo.se/iodine/" },
  { id: "adguard-free", name: "AdGuard VPN free tier", kind: "free-vpn", tunnelsInWicked: false, officialClientOnly: true,
    sellable: false, cardRequired: false, accountRequired: true,
    catchNote: "Free tier is monthly-data capped, limited locations. Official app only, own use, never resell.",
    url: "https://adguard-vpn.com/" },
  { id: "hotspot-basic", name: "Hotspot Shield Basic (free)", kind: "free-vpn", tunnelsInWicked: false, officialClientOnly: true,
    sellable: false, cardRequired: false, accountRequired: true,
    catchNote: "Ad-supported, one location, speed capped. Official app only; a backup, not a Mullvad replacement.",
    url: "https://www.hotspotshield.com/" },
];
export const freeSourceById = (id: string) => FREE_TUNNEL_SOURCES.find(s => s.id === id) ?? null;
export function canSellFreeSource(id: string): boolean { return freeSourceById(id)?.sellable ?? false; }
export type FreeGoal = "no-account" | "sell" | "censored-network" | "backup";
export function recommendFreeSources(goal: FreeGoal): FreeSource[] {
  const all = FREE_TUNNEL_SOURCES;
  switch (goal) {
    case "no-account": return all.filter(s => !s.accountRequired && !s.cardRequired);
    case "sell": return all.filter(s => s.sellable);
    case "censored-network": return all.filter(s => ["psiphon", "lantern", "snowflake", "webtunnel", "wstunnel-own", "iodine-own"].includes(s.id));
    case "backup": return all.filter(s => s.officialClientOnly);
  }
}

// ---- Protection hardening score -------------------------------------------
// Points only for checks the user marks proven; nothing is assumed.
export interface HardeningCheck { id: string; label: string; points: number; how: string; }
export const HARDENING_CHECKS: HardeningCheck[] = [
  { id: "kill-switch-proof", label: "Kill switch proof harness PASS on Windows", points: 20,
    how: "Settings → kill-switch proof; still gated until it passes on your PC — no fake pass." },
  { id: "dns-inside", label: "DNS inside the tunnel (leak test clean)", points: 15,
    how: "Generated configs put DNS in-tunnel; verify with the leak panel after connecting." },
  { id: "ipv6-covered", label: "IPv6 covered (::/0) or disabled", points: 10,
    how: "Full-tunnel configs include ::/0; leak audit refuses IPv6-leak configs." },
  { id: "webrtc", label: "WebRTC leak checked in browser", points: 10,
    how: "Privacy score panel; disable WebRTC or use a browser that routes it via the tunnel." },
  { id: "ip-verdict", label: "IP verdict HIDDEN after connect (pin moved)", points: 15,
    how: "Check IP before/after on the map; HIDDEN only when the exit IP really changed." },
  { id: "pinned-binaries", label: "Bundled binaries pinned + hash-verified in CI", points: 10,
    how: "WireGuard, WinTun and Tor Expert Bundle are version+SHA-256 pinned; build fails on mismatch." },
  { id: "no-path-binaries", label: "Service never runs binaries from PATH", points: 10,
    how: "wireguard.exe/warp-cli.exe/tor.exe resolve only from bundled or Program Files paths." },
  { id: "access-enforced", label: "Deny/revoke kills token + peer (tested)", points: 10,
    how: "Admin deny bumps epoch and removes the WireGuard peer; anti-bypass tests prove it." },
];
export function hardeningScore(provenIds: string[]): { score: number; max: number; missing: HardeningCheck[] } {
  const proven = new Set(provenIds);
  const max = HARDENING_CHECKS.reduce((a, c) => a + c.points, 0);
  const score = HARDENING_CHECKS.filter(c => proven.has(c.id)).reduce((a, c) => a + c.points, 0);
  return { score, max, missing: HARDENING_CHECKS.filter(c => !proven.has(c.id)) };
}

const S = {
  en: { title: "More free tunnel sources + hardening", sources: "Free sources (honest catches)",
    hardening: "Protection hardening score", proven: "proven", ownUse: "own use only", sellable: "sellable (your server)",
    tor: "Bundled Tor (official tor.exe)", warp: "WARP detection (official client)",
    startTor: "Start Tor", stopTor: "Stop Tor", checkWarp: "Check WARP", checkTor: "Tor status" },
  es: { title: "Más fuentes gratuitas + endurecimiento", sources: "Fuentes gratuitas (límites honestos)",
    hardening: "Puntuación de protección", proven: "probado", ownUse: "solo uso propio", sellable: "vendible (tu servidor)",
    tor: "Tor incluido (tor.exe oficial)", warp: "Detección WARP (cliente oficial)",
    startTor: "Iniciar Tor", stopTor: "Detener Tor", checkWarp: "Revisar WARP", checkTor: "Estado Tor" },
} as const;
export type HardeningKey = keyof typeof S.en;
export function t11(lang: Lang, key: HardeningKey): string { return S[lang][key] ?? S.en[key]; }
