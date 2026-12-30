// v0.3.7: legal free routes to a real tunnel — research + ToS-safe importers.
// Free VPNs exist, but each free route has a catch. This catalog says the
// catch out loud. Rules baked in: no scraping server lists, no abusing free
// tiers, no reselling someone else's free service, no fake locations.
// Third-party free configs are for John's OWN use; sellable=false always.
import { parseWireGuardConfig } from "./vpn-core.ts";
import { parseOpenVpnConfig, parseShadowsocksUri } from "./methods.ts";
import { allowedIpsCoverage } from "./connection-options.ts";

export type RouteKind = "own" | "free-vps" | "free-provider-import" | "public-relay"
  | "official-app-only" | "self-host-mesh" | "anonymity-network";
export interface FreeRoute {
  id: string; name: string; kind: RouteKind;
  cost: string; cardRequired: boolean; accountRequired: boolean;
  /** Can Wicked sell access that rides on this route? */
  sellable: boolean;
  /** Does Wicked tunnel through it today (vs import/validate/guide only)? */
  tunnelsToday: boolean;
  locations: string; how: string; limits: string; tosNote: string; url: string;
}
export const FREE_ROUTES: FreeRoute[] = [
  { id:"home-server", name:"Home server (your PC/router)", kind:"own",
    cost:"$0", cardRequired:false, accountRequired:false, sellable:false, tunnelsToday:true,
    locations:"Your home IP (residential)",
    how:"Home server wizard generates real WireGuard configs; connect own tunnel.",
    limits:"Needs public IP + UDP port-forward (CGNAT breaks it); home upload = speed ceiling; no DDoS scrubbing.",
    tosNote:"Your own connection — personal/beta use. Selling home bandwidth needs ISP terms check.",
    url:"https://www.wireguard.com/install/" },
  { id:"oracle-free", name:"Oracle Cloud Always Free VPS", kind:"free-vps",
    cost:"$0 (Always Free)", cardRequired:true, accountRequired:true, sellable:false, tunnelsToday:true,
    locations:"1 region you pick at signup",
    how:"Provision ARM VM, run server/wireguard install pack, add server in admin panel.",
    limits:"Card required for identity verify ($0 charged); idle instances can be reclaimed; capacity often unavailable.",
    tosNote:"Free tier is for your workloads; reselling VPN access on it risks account termination — beta/proof only.",
    url:"https://www.oracle.com/cloud/free/" },
  { id:"proton-free", name:"Proton VPN Free (config import)", kind:"free-provider-import",
    cost:"$0", cardRequired:false, accountRequired:true, sellable:false, tunnelsToday:true,
    locations:"Free servers in ~10 countries (Proton picks/rotates on free)",
    how:"account.protonvpn.com → Downloads → WireGuard configuration → Create → Download .conf → import here.",
    limits:"1 device at a time on free; no port forwarding / NetShield / Secure Core on free; speed can be capped by load.",
    tosNote:"Proton officially supports third-party WireGuard clients with these configs — for YOUR account only. Never resell or share.",
    url:"https://protonvpn.com/support/wireguard-configurations" },
  { id:"windscribe-free", name:"Windscribe Free (config import)", kind:"free-provider-import",
    cost:"$0 (data-capped)", cardRequired:false, accountRequired:true, sellable:false, tunnelsToday:true,
    locations:"Free locations only",
    how:"Windscribe account → Config Generators → WireGuard/OpenVPN → download → import here.",
    limits:"Monthly data cap on free (more with verified email); config generation may be plan-gated — check your account.",
    tosNote:"Your own account/config only. No resale, no multi-account cap dodging.",
    url:"https://windscribe.com/getconfig/wireguard" },
  { id:"vpngate", name:"VPN Gate public relays (manual import)", kind:"public-relay",
    cost:"$0, no account", cardRequired:false, accountRequired:false, sellable:false, tunnelsToday:false,
    locations:"Volunteer relays worldwide (changes constantly)",
    how:"Pick a relay YOURSELF on vpngate.net, download its OpenVPN config, import here for validation. Wicked does not scrape their list.",
    limits:"LOGS: connection logs kept 3+ months by design; volunteer operators are strangers; reliability varies; OpenVPN engine not bundled yet.",
    tosNote:"Academic project (Univ. of Tsukuba). Personal use; never sell relay access; never use for banking/sensitive logins.",
    url:"https://www.vpngate.net/en/" },
  { id:"cloudflare-warp", name:"Cloudflare WARP (official app only)", kind:"official-app-only",
    cost:"$0", cardRequired:false, accountRequired:false, sellable:false, tunnelsToday:false,
    locations:"Nearest Cloudflare edge — you cannot pick a country",
    how:"Install Cloudflare's official 1.1.1.1/WARP app yourself. Wicked does not bundle, proxy, or resell it.",
    limits:"Not an identity-hiding VPN by Cloudflare's own statement; no location choice, no port forwarding.",
    tosNote:"Cloudflare terms prohibit using its services to provide a VPN/proxy service — WARP can never be a Wicked location.",
    url:"https://one.one.one.one/" },
  { id:"outline-selfhost", name:"Outline (self-hosted Shadowsocks)", kind:"self-host-mesh",
    cost:"$0 software + your server", cardRequired:false, accountRequired:false, sellable:true, tunnelsToday:false,
    locations:"Wherever your server is",
    how:"Run Outline server on your VPS/home box, paste the ss:// access key here to validate.",
    limits:"Shadowsocks is a proxy, not full-device tunnel in Wicked yet; needs a server you control.",
    tosNote:"Open source (Apache-2.0). Sellable only on servers you own/rent with resale allowed.",
    url:"https://getoutline.org/" },
  { id:"amnezia-selfhost", name:"AmneziaVPN (self-hosted, obfuscated)", kind:"self-host-mesh",
    cost:"$0 software + your server", cardRequired:false, accountRequired:false, sellable:true, tunnelsToday:false,
    locations:"Wherever your server is",
    how:"Amnezia app installs protocols on your VPS over SSH; paste vpn:// key here to validate.",
    limits:"Needs your server; AmneziaWG engine not bundled in Wicked yet — validated import only.",
    tosNote:"Open source. Same rule: your server, your rules; check host resale terms before selling.",
    url:"https://amnezia.org/" },
  { id:"headscale", name:"Headscale (self-hosted Tailscale control)", kind:"self-host-mesh",
    cost:"$0 software + small VPS", cardRequired:false, accountRequired:false, sellable:false, tunnelsToday:false,
    locations:"Exit node = your own device/server location",
    how:"Run Headscale, point official Tailscale clients at it, use a home/VPS exit node.",
    limits:"Mesh/exit-node model, not public locations; you patch the control server.",
    tosNote:"BSD-3 open source. Great for personal/family; not a public VPN product by itself.",
    url:"https://headscale.net/" },
  { id:"netbird", name:"NetBird (self-host or free cloud)", kind:"self-host-mesh",
    cost:"$0 self-host / free cloud tier", cardRequired:false, accountRequired:true, sellable:false, tunnelsToday:false,
    locations:"Exit node = your own device/server location",
    how:"Self-host NetBird or use free cloud (5 users/100 machines), add exit node.",
    limits:"Mesh model; server parts AGPLv3 — obligations if modified/hosted for others.",
    tosNote:"Free cloud is for your team; don't resell NetBird cloud access.",
    url:"https://netbird.io/" },
  { id:"tailscale-personal", name:"Tailscale Personal (free)", kind:"self-host-mesh",
    cost:"$0 personal", cardRequired:false, accountRequired:true, sellable:false, tunnelsToday:false,
    locations:"Exit node = your own device location",
    how:"Install Tailscale, set a home device as exit node, route through it.",
    limits:"Personal/non-commercial free tier; exit IP is your home IP.",
    tosNote:"Free tier is personal use — never sell access through it.",
    url:"https://tailscale.com/pricing" },
  { id:"nebula-yggdrasil", name:"Nebula / Yggdrasil (overlay networks)", kind:"self-host-mesh",
    cost:"$0 open source", cardRequired:false, accountRequired:false, sellable:false, tunnelsToday:false,
    locations:"Your own nodes only",
    how:"Run nodes on devices you control; route/exit through a node with a public IP.",
    limits:"No public exits; setup is manual; throughput depends on your nodes.",
    tosNote:"MIT/LGPL open source — building blocks, not locations.",
    url:"https://github.com/slackhq/nebula" },
  { id:"tor-i2p", name:"Tor / I2P (anonymity, not a VPN)", kind:"anonymity-network",
    cost:"$0", cardRequired:false, accountRequired:false, sellable:false, tunnelsToday:false,
    locations:"Exit country varies, cannot promise one",
    how:"Use Tor Browser / I2P router officially; Wicked does not tunnel system traffic through them.",
    limits:"Slow; many sites block Tor exits; not for streaming/gaming/torrents.",
    tosNote:"Free networks run by volunteers — respect their policies; never sell 'Tor locations'.",
    url:"https://www.torproject.org/" },
];
export const FREE_ROUTES_NOTE =
  "Free routes are for proving the tunnel and your own use. Selling needs servers you control with resale allowed — sales then fund more locations. Nothing here scrapes lists or abuses free tiers.";

export function canSellOn(routeId: string): { ok: boolean; reason: string } {
  const r = FREE_ROUTES.find(x => x.id === routeId);
  if (!r) return { ok: false, reason: "Unknown route — not sellable." };
  return r.sellable
    ? { ok: true, reason: `${r.name}: sellable only on servers you own/rent with resale allowed.` }
    : { ok: false, reason: `${r.name}: NOT sellable. ${r.tosNote}` };
}

export type FreeGoal = "replace-paid" | "no-card" | "sell" | "many-locations";
export function recommendFreeRoutes(goal: FreeGoal): { route: FreeRoute; why: string }[] {
  const pick = (id: string, why: string) => ({ route: FREE_ROUTES.find(r => r.id === id)!, why });
  switch (goal) {
    case "replace-paid": return [
      pick("proton-free", "Real free locations today via official WireGuard config import — closest free Mullvad replacement."),
      pick("home-server", "Your residential IP, no account, tunnels today."),
      pick("oracle-free", "Your own server/location if you can pass card verify.")];
    case "no-card": return [
      pick("home-server", "Only truly no-card, no-account real tunnel you control."),
      pick("proton-free", "No card; free account + config import."),
      pick("vpngate", "No card/account, but logs + strangers — last resort.")];
    case "sell": return [
      pick("outline-selfhost", "Open-source stack on your server; sales fund real VPS locations."),
      pick("amnezia-selfhost", "Obfuscated protocols on your server for censored networks.")];
    case "many-locations": return [
      pick("proton-free", "Free countries via config import (Proton-controlled)."),
      pick("vpngate", "Many volunteer countries, with logging warning."),
      pick("oracle-free", "One region per account — do not multi-account to farm regions.")];
  }
}

// --- Importer: classify a config the user obtained themselves ---
export interface ImportResult {
  ok: boolean; kind: "wireguard" | "openvpn" | "outline-ss" | "amnezia" | "unknown";
  routeId: string; summary: string; warnings: string[]; sellable: boolean;
}
export function classifyImportedConfig(text: string, filename = ""): ImportResult {
  const t = String(text ?? "").trim();
  const name = filename.toLowerCase();
  const base = { sellable: false };
  if (/^ss:\/\//i.test(t)) {
    const s = parseShadowsocksUri(t);
    return { ...base, ok: s.ok, kind: "outline-ss", routeId: "outline-selfhost",
      summary: s.ok ? `Outline/Shadowsocks key for ${s.host}:${s.port} (${s.method}). Password not shown.` : (s.error ?? "Invalid ss:// key."),
      warnings: s.ok ? ["Proxy key, not a full-device tunnel in Wicked yet.", "Only use keys from a server you control or were given."] : [] };
  }
  if (/^vpn:\/\//i.test(t)) {
    const body = t.slice(6).replace(/\s/g, "");
    const valid = /^[A-Za-z0-9+/=_-]+$/.test(body) && body.length > 40;
    return { ...base, ok: valid, kind: "amnezia", routeId: "amnezia-selfhost",
      summary: valid ? "Amnezia vpn:// key recognized (contents not decoded/shown)." : "Not a valid Amnezia vpn:// key.",
      warnings: valid ? ["Validated import only — Amnezia engine not bundled yet."] : [] };
  }
  if (/\[Interface\]/i.test(t) && /\[Peer\]/i.test(t)) {
    const wg = parseWireGuardConfig(t);
    const ep = wg.summary?.endpoint ?? "";
    const routeId = /proton/i.test(name + ep) ? "proton-free"
      : /windscribe/i.test(name + ep) ? "windscribe-free" : "home-server";
    const warnings: string[] = [];
    if (wg.ok && !wg.summary!.fullTunnel) warnings.push("Not full-tunnel (AllowedIPs does not cover all IPv4) — some traffic bypasses the VPN.");
    if (wg.ok && wg.summary!.fullTunnel && !allowedIpsCoverage(wg.summary!.allowedIPs).ipv6Full)
      warnings.push("IPv6 not in AllowedIPs — possible IPv6 leak; Wicked adds ::/0 on connect prep.");
    if (routeId !== "home-server") warnings.push("Third-party free config: your account only, never resell/share.");
    return { ...base, ok: wg.ok, kind: "wireguard", routeId,
      summary: wg.ok ? `WireGuard config → ${ep} (${wg.summary!.fullTunnel ? "full tunnel" : "split tunnel"}). Private key redacted, never stored by this panel.`
        : wg.errors.join(" "),
      warnings };
  }
  if (/^\s*client\b/m.test(t) || /^\s*remote\s+\S+\s+\d+/m.test(t) || name.endsWith(".ovpn")) {
    const ov = parseOpenVpnConfig(t);
    const isGate = /vpngate|public-vpn/i.test(name + t);
    const warnings: string[] = ["OpenVPN engine not bundled yet — validated import only."];
    if (isGate) warnings.push("VPN Gate relay: connection logs kept 3+ months, volunteer operator. No banking/sensitive logins.");
    if (ov.ok && ov.needsAuth) warnings.push("Needs username/password (auth-user-pass) — enter it in the official client, never share it here.");
    return { ...base, ok: ov.ok, kind: "openvpn", routeId: isGate ? "vpngate" : "windscribe-free",
      summary: ov.ok ? `OpenVPN config → ${ov.remote}:${ov.port}/${ov.proto}.` : (ov.error ?? "Invalid OpenVPN config."),
      warnings };
  }
  return { ...base, ok: false, kind: "unknown", routeId: "",
    summary: "Unrecognized config. Paste a WireGuard .conf, OpenVPN .ovpn, Outline ss:// key, or Amnezia vpn:// key you obtained yourself.",
    warnings: [] };
}

export const STRINGS8 = {
  en: { title: "Free routes (legal, honest)", import: "Import a free config you got yourself",
    goal: "Goal", sellable: "Sellable", notSellable: "Own use only", tunnels: "Tunnels today" },
  es: { title: "Rutas gratis (legales, honestas)", import: "Importa una config gratis que conseguiste tú",
    goal: "Meta", sellable: "Vendible", notSellable: "Solo uso propio", tunnels: "Túnel hoy" },
} as const;
export function t8(lang: "en" | "es", key: keyof typeof STRINGS8.en) {
  return STRINGS8[lang][key] ?? STRINGS8.en[key];
}
