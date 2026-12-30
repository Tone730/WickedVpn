// Pure client logic for Wicked VPN. No network, no storage, no fake claims:
// sample locations are labeled sample, and nothing here creates a tunnel.
import { allowedIpsCoverage } from "./connection-options.ts";
export type LocationKind = "datacenter" | "residential" | "local" | "own-server";
export type Protocol = "wireguard" | "openvpn" | "vpnhood";
export interface VpnLocation {
  id: string; country: string; city: string; code: string; region: string;
  kind: LocationKind; protocols: Protocol[]; sample: boolean;
  host: string | null; port: number | null;
  latencyMs: number | null; loadPct: number | null;
  features: string[]; // e.g. "multihop", "port-forwarding", "obfuscation"
}
const S = (id:string,country:string,city:string,code:string,region:string,kind:LocationKind,latencyMs:number,loadPct:number):VpnLocation=>({
  id,country,city,code,region,kind,sample:true,host:null,port:null,latencyMs,loadPct,
  protocols:["wireguard","openvpn","vpnhood"],features:["multihop","obfuscation"]});
// Illustrative directory only — no real servers exist yet (see docs/GO_LIVE.md).
export const SAMPLE_LOCATIONS: VpnLocation[] = [
  S("us-nyc-dc","United States","New York","US","Americas","datacenter",24,32),
  S("us-mia-dc","United States","Miami","US","Americas","datacenter",31,18),
  S("us-lax-dc","United States","Los Angeles","US","Americas","datacenter",68,46),
  S("ca-tor-dc","Canada","Toronto","CA","Americas","datacenter",39,27),
  S("gb-lon-dc","United Kingdom","London","GB","Europe","datacenter",92,41),
  S("de-fra-dc","Germany","Frankfurt","DE","Europe","datacenter",105,23),
  S("nl-ams-dc","Netherlands","Amsterdam","NL","Europe","datacenter",111,19),
  S("jp-tyo-dc","Japan","Tokyo","JP","Asia Pacific","datacenter",168,37),
  S("sg-sin-dc","Singapore","Singapore","SG","Asia Pacific","datacenter",192,29),
  S("us-nyc-res","United States","New York (residential)","US","Americas","residential",38,12),
  S("gb-lon-res","United Kingdom","London (residential)","GB","Europe","residential",104,9),
  S("local-lan","Local network","This device / LAN","LAN","Local","local",2,0),
];
export function locationScore(l: VpnLocation): number {
  // Lower is better. Unknown latency/load rank last, never invented.
  const lat = l.latencyMs ?? 9999, load = l.loadPct ?? 100;
  return lat + load * 0.5 + (l.sample ? 10000 : 0);
}
export function rankLocations(list: VpnLocation[], kind?: LocationKind | "all"): VpnLocation[] {
  return list.filter(l => !kind || kind === "all" || l.kind === kind)
    .slice().sort((a,b) => locationScore(a) - locationScore(b));
}
const HOST_RE = /^[a-zA-Z0-9.-]+$/;
export function validateDirectory(input: unknown): { ok: boolean; errors: string[]; locations: VpnLocation[] } {
  const errors: string[] = []; const out: VpnLocation[] = [];
  if (!Array.isArray(input)) return { ok:false, errors:["Directory must be a JSON array."], locations:[] };
  input.forEach((raw, i) => {
    const l = raw as Record<string, unknown>;
    const bad = (m:string)=>errors.push(`entry ${i}: ${m}`);
    if (!l || typeof l !== "object") { bad("not an object"); return; }
    for (const k of ["id","country","city","code","region","kind","host"]) if (typeof l[k] !== "string" || !(l[k] as string)) bad(`${k} required`);
    if (!["datacenter","residential","local","own-server"].includes(String(l.kind))) bad("kind invalid");
    if (typeof l.host === "string" && !HOST_RE.test(l.host)) bad("host invalid");
    if (typeof l.port !== "number" || l.port < 1 || l.port > 65535) bad("port invalid");
    if (errors.length) return;
    out.push({ id:String(l.id),country:String(l.country),city:String(l.city),code:String(l.code),region:String(l.region),
      kind:l.kind as LocationKind, sample:false, host:String(l.host), port:l.port as number,
      protocols:(Array.isArray(l.protocols)?l.protocols.filter(p=>["wireguard","openvpn","vpnhood"].includes(String(p))):["wireguard"]) as Protocol[],
      latencyMs: typeof l.latencyMs==="number"?l.latencyMs:null, loadPct: typeof l.loadPct==="number"?l.loadPct:null,
      features: Array.isArray(l.features)?l.features.map(String):[] });
  });
  return { ok: errors.length === 0, errors, locations: out };
}
// --- WireGuard config import (parse + validate; private key never stored by UI) ---
export interface WgSummary { endpoint:string; allowedIPs:string[]; dns:string[]; address:string[];
  mtu:number|null; persistentKeepalive:number|null; hasPresharedKey:boolean; fullTunnel:boolean }
const WG_KEY = /^[A-Za-z0-9+/]{43}=$/;
const CIDR = /^(\d{1,3}\.){3}\d{1,3}\/\d{1,2}$|^[0-9a-fA-F:]+\/\d{1,3}$/;
export function parseWireGuardConfig(text: string): { ok:boolean; errors:string[]; summary:WgSummary|null; redacted:string } {
  const errors: string[] = []; const kv: Record<string,string> = {}; let section = "";
  const redacted = text.replace(/(PrivateKey|PresharedKey)\s*=.*/gi, "$1 = [redacted]");
  for (const line of text.split(/\r?\n/)) {
    const t = line.trim(); if (!t || t.startsWith("#")) continue;
    const sec = t.match(/^\[(\w+)\]$/); if (sec) { section = sec[1].toLowerCase(); continue; }
    const m = t.match(/^([A-Za-z]+)\s*=\s*(.+)$/); if (!m) { errors.push(`Unparseable line: ${t.slice(0,40)}`); continue; }
    kv[`${section}.${m[1].toLowerCase()}`] = m[2].trim();
  }
  if (!WG_KEY.test(kv["interface.privatekey"] ?? "")) errors.push("Interface PrivateKey missing or not a valid WireGuard key.");
  if (!WG_KEY.test(kv["peer.publickey"] ?? "")) errors.push("Peer PublicKey missing or not a valid WireGuard key.");
  const endpoint = kv["peer.endpoint"] ?? "";
  const ep = endpoint.match(/^(.+):(\d{1,5})$/);
  if (!ep || Number(ep[2]) < 1 || Number(ep[2]) > 65535) errors.push("Peer Endpoint must be host:port.");
  const allowedIPs = (kv["peer.allowedips"] ?? "").split(",").map(s=>s.trim()).filter(Boolean);
  if (!allowedIPs.length || !allowedIPs.every(c=>CIDR.test(c))) errors.push("Peer AllowedIPs must be CIDR ranges (0.0.0.0/0, ::/0 for full tunnel).");
  const address = (kv["interface.address"] ?? "").split(",").map(s=>s.trim()).filter(Boolean);
  if (!address.length) errors.push("Interface Address required.");
  if (errors.length) return { ok:false, errors, summary:null, redacted };
  return { ok:true, errors, redacted, summary:{ endpoint, allowedIPs, address,
    dns:(kv["interface.dns"]??"").split(",").map(s=>s.trim()).filter(Boolean),
    mtu: kv["interface.mtu"]?Number(kv["interface.mtu"]):null,
    persistentKeepalive: kv["peer.persistentkeepalive"]?Number(kv["peer.persistentkeepalive"]):null,
    hasPresharedKey: WG_KEY.test(kv["peer.presharedkey"] ?? ""),
    fullTunnel: allowedIpsCoverage(allowedIPs).fullTunnel } };
}
// --- Anonymous account number (Mullvad-style; local concept until backend exists) ---
export function generateAccountId(rand: () => number = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2**32): string {
  let digits = ""; while (digits.length < 16) digits += String(Math.floor(rand() * 10));
  return digits.replace(/(\d{4})(?=\d)/g, "$1 ");
}
export function validAccountId(v: string): boolean { return /^\d{16}$/.test(v.replace(/\s/g,"")); }
// --- Settings: every automation/protection toggle OFF by default (John's rule) ---
export interface VpnSettings {
  protocol: Protocol; killSwitch:boolean; dnsLeakProtection:boolean; ipv6Block:boolean;
  multihop:boolean; obfuscation:boolean; splitTunnel:boolean; lanAccess:boolean;
  portForwarding:boolean; quantumResistantPsk:boolean; trackerBlocking:boolean;
  dnsMode:"tunnel"|"doh"|"dot"|"custom"; customDns:string; mtu:number; // 0 = auto
  splitTunnelApps:string[]; entryLocationId:string; exitLocationId:string;
}
export const DEFAULT_VPN_SETTINGS: VpnSettings = {
  protocol:"wireguard", killSwitch:false, dnsLeakProtection:false, ipv6Block:false,
  multihop:false, obfuscation:false, splitTunnel:false, lanAccess:false,
  portForwarding:false, quantumResistantPsk:false, trackerBlocking:false,
  dnsMode:"tunnel", customDns:"", mtu:0, splitTunnelApps:[], entryLocationId:"", exitLocationId:"",
};
export function mergeVpnSettings(raw: unknown): VpnSettings {
  const r = (raw && typeof raw === "object") ? raw as Record<string,unknown> : {};
  const out = { ...DEFAULT_VPN_SETTINGS };
  for (const k of Object.keys(out) as (keyof VpnSettings)[]) {
    const v = r[k]; if (v === undefined) continue;
    if (typeof out[k] === "boolean" && typeof v === "boolean") (out as any)[k] = v;
    else if (k === "protocol" && ["wireguard","openvpn","vpnhood"].includes(String(v))) out.protocol = v as Protocol;
    else if (k === "dnsMode" && ["tunnel","doh","dot","custom"].includes(String(v))) out.dnsMode = v as VpnSettings["dnsMode"];
    else if (k === "mtu" && typeof v === "number" && (v === 0 || (v >= 576 && v <= 9000))) out.mtu = v;
    else if (k === "splitTunnelApps" && Array.isArray(v)) out.splitTunnelApps = v.map(String).slice(0,100);
    else if (k !== "protocol" && k !== "dnsMode" && typeof out[k] === "string" && typeof v === "string") (out as any)[k] = v.slice(0,200);
  }
  return out;
}
export function estimateSpeedNote(latencyMs: number|null): string {
  if (latencyMs === null) return "Unknown — measure with the latency probe.";
  if (latencyMs < 40) return "Nearby server: minimal added latency expected.";
  if (latencyMs < 100) return "Regional server: small latency increase.";
  return "Far server: expect noticeable latency; pick a closer location for gaming.";
}
