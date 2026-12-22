// v0.5.7: maximal expansion, wired-first.
// WIRED: system-wide Windows proxy (service registry save/restore, OFF
// default), split-tunnel per-app rule validation + service apply (WFP
// per-app filters gated experimental, consent required), multi-hop chain
// builders (Tor via SOCKS5, Xray outbound chaining), connection profiles
// import/export (secrets stripped), scheduled connect logic (OFF default),
// bandwidth budget limiter math, DNS filter list builder for dnscrypt,
// crash-recovery state, update channel, kill-switch proof verdict.
// GUIDE (honest): TUN/tun2socks (GPL engines not bundled), own-server packs
// in server/own-proxy/.
export const SYSTEM_PROXY_PORTS = [1080, 10808, 10809, 10812, 10813] as const;
export function validateSystemProxy(port: number, kind: string) {
  if (!(SYSTEM_PROXY_PORTS as readonly number[]).includes(port))
    return { ok: false as const, error: `Port must be a local Wicked proxy port (${SYSTEM_PROXY_PORTS.join(", ")}).` };
  if (!["socks5", "http"].includes(kind)) return { ok: false as const, error: "Kind must be socks5 or http." };
  return { ok: true as const, server: kind === "socks5" ? `socks=127.0.0.1:${port}` : `127.0.0.1:${port}`,
    note: "Windows user proxy (HKCU). Original settings saved and restored on off/quit. Apps ignoring system proxy are NOT covered." };
}
// ---- split-tunnel per-app rules -------------------------------------------
export interface SplitRule { app: string; mode: "tunnel" | "bypass" | "block" }
export function validateSplitRules(rules: SplitRule[]) {
  if (!Array.isArray(rules) || rules.length > 50) return { ok: false as const, error: "Max 50 app rules." };
  const seen = new Set<string>();
  for (const r of rules) {
    if (!/^[a-zA-Z]:\\[^<>:"|?*]+\.exe$/i.test(r.app ?? ""))
      return { ok: false as const, error: `App must be a full .exe path: ${String(r.app).slice(0, 60)}` };
    if (!["tunnel", "bypass", "block"].includes(r.mode)) return { ok: false as const, error: "Mode tunnel|bypass|block." };
    const k = r.app.toLowerCase(); if (seen.has(k)) return { ok: false as const, error: "Duplicate app rule." };
    seen.add(k);
  }
  return { ok: true as const, rules, plan: rules.map(r =>
    `${r.mode.toUpperCase()} ${r.app.split("\\").pop()} — WFP ALE app-id filter (experimental, consent, proof required)`) };
}
// ---- multi-hop chains ------------------------------------------------------
export function buildTorChain(socksPort: number) {
  if (!(SYSTEM_PROXY_PORTS as readonly number[]).includes(socksPort))
    return { ok: false as const, error: "Chain Tor through a local Wicked SOCKS5 port." };
  return { ok: true as const, torrc: [`SocksPort 9050`, `Socks5Proxy 127.0.0.1:${socksPort}`],
    note: "Tor → your proxy → internet. Slower; exit IP is Tor's. Verify IP moves." };
}
export function buildXrayChain(firstTag: string, secondTag: string) {
  const ok = (s: string) => /^[a-z0-9_-]{1,32}$/i.test(s ?? "");
  if (!ok(firstTag) || !ok(secondTag) || firstTag === secondTag)
    return { ok: false as const, error: "Two different outbound tags (letters/digits/_-)." };
  return { ok: true as const, config: { outbounds: [
    { tag: firstTag, protocol: "socks", streamSettings: { sockopt: { dialerProxy: secondTag } } },
    { tag: secondTag, protocol: "freedom" }] },
    note: "Xray dialerProxy chaining: first outbound dials through second. Fill in your server settings; no public servers bundled." };
}
export const CHAIN_COMBOS = [
  { id: "tor-proxy", label: "Tor → proxy (SOCKS5)", wired: "config" },
  { id: "proxy-proxy", label: "Proxy → proxy (Xray dialerProxy)", wired: "config" },
  { id: "proxy-wg", label: "Proxy → WireGuard (UDP over wstunnel)", wired: "guide" },
  { id: "wg-tor", label: "WireGuard → Tor (SOCKS5 9050 in apps)", wired: "guide" },
] as const;
// ---- profiles import/export (secrets stripped) -----------------------------
const SECRET_RE = /(password|passwd|privatekey|presharedkey|secret|token|uuid|accesskey)/i;
export function exportProfiles(profiles: any[]) {
  const clean = (profiles ?? []).slice(0, 50).map(p => {
    const o: any = {};
    for (const [k, v] of Object.entries(p ?? {}))
      if (!SECRET_RE.test(k) && typeof v !== "object") o[k] = String(v).slice(0, 200);
    return o;
  }).filter(p => p.name);
  return { ok: true as const, json: JSON.stringify({ wickedProfiles: 1, profiles: clean }, null, 2), count: clean.length };
}
export function importProfiles(json: string) {
  try {
    const d = JSON.parse(json);
    if (d?.wickedProfiles !== 1 || !Array.isArray(d.profiles)) throw 0;
    const profiles = d.profiles.slice(0, 50).filter((p: any) => p?.name)
      .map((p: any) => ({ name: String(p.name).slice(0, 60), kind: String(p.kind ?? "wireguard").slice(0, 32),
        location: String(p.location ?? "").slice(0, 60) }));
    return { ok: true as const, profiles };
  } catch { return { ok: false as const, error: "Not a Wicked profiles file." }; }
}
// ---- scheduled connect (OFF default) ---------------------------------------
export function scheduleDue(enabled: boolean, hhmm: string, now: Date, lastRunDay: string) {
  if (!enabled) return false;
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(hhmm ?? ""); if (!m) return false;
  const day = now.toISOString().slice(0, 10);
  return lastRunDay !== day && now.getHours() * 60 + now.getMinutes() >= Number(m[1]) * 60 + Number(m[2]);
}
// ---- bandwidth budget limiter ----------------------------------------------
export function bandwidthBudget(usedBytes: number, limitMbps: number, elapsedSec: number) {
  if (!(limitMbps > 0) || !(elapsedSec > 0)) return { ok: false as const, error: "Limit and elapsed must be positive." };
  const allowed = limitMbps * 1e6 / 8 * elapsedSec;
  return { ok: true as const, over: usedBytes > allowed, allowedBytes: Math.round(allowed),
    note: "Budget math only — Wicked warns/pauses reconnects, it does not throttle the OS NIC (honest limit)." };
}
// ---- DNS filtering ----------------------------------------------------------
export function buildDnsBlocklist(domains: string[]) {
  const clean = [...new Set((domains ?? []).map(d => String(d).trim().toLowerCase())
    .filter(d => /^[a-z0-9]([a-z0-9.-]*[a-z0-9])?\.[a-z]{2,}$/.test(d)))].slice(0, 500);
  return { ok: clean.length > 0, count: clean.length,
    text: clean.map(d => `${d} -`).join("\n"),
    note: "dnscrypt-proxy blocked-names.txt format. Applies only when DNSCrypt engine runs and apps use 127.0.0.1:5353." };
}
// ---- crash recovery + update channel ---------------------------------------
export function recoveryState(s: any) {
  return { version: 1, wasConnected: s?.wasConnected === true,
    kind: String(s?.kind ?? "").slice(0, 32), savedAt: new Date().toISOString(),
    action: s?.wasConnected ? "offer-reconnect" : "none" };
}
export const UPDATE_CHANNELS = ["stable", "beta"] as const;
export function updateChannelUrl(channel: string) {
  return channel === "beta"
    ? "https://github.com/Tone730/WickedVpn/releases (beta: newest build, may break)"
    : "https://github.com/Tone730/WickedVpn/actions (stable: green Windows Build artifact)";
}
// ---- kill-switch proof harness verdict --------------------------------------
export function killSwitchProof(steps: Record<string, boolean>) {
  const need = ["tunnelUp", "killTunnelProcess", "trafficBlocked", "dnsBlocked", "rebootStillBlocked", "cleanupRestores"];
  const missing = need.filter(k => steps?.[k] !== true);
  return { verdict: missing.length === 0 ? "PASS" : "NOT PROVEN", missing,
    note: "PASS only when every step was measured on Windows. Until then kill switch stays experimental opt-in." };
}
// ---- own-server region pins (not live) --------------------------------------
export const OWN_REGION_PINS = [
  ["Ashburn", "United States (Oracle us-ashburn)", 39.04, -77.49], ["Phoenix", "United States (Oracle us-phoenix)", 33.45, -112.07],
  ["Frankfurt", "Germany (Oracle eu-frankfurt)", 50.11, 8.68], ["London", "United Kingdom (Oracle uk-london)", 51.51, -0.13],
  ["Tokyo", "Japan (Oracle ap-tokyo)", 35.68, 139.69], ["Sydney", "Australia (Oracle ap-sydney)", -33.87, 151.21],
  ["Sao Paulo", "Brazil (Oracle sa-saopaulo)", -23.55, -46.63], ["Mumbai", "India (Oracle ap-mumbai)", 19.08, 72.88],
] as const;
export const T5 = {
  title: ["Expansion pack", "Paquete de expansión"],
  sysProxy: ["System-wide proxy (OFF default)", "Proxy del sistema (OFF por defecto)"],
  split: ["Split-tunnel per app", "Túnel dividido por app"],
  chain: ["Multi-hop chains", "Cadenas multi-hop"],
  profiles: ["Profiles import/export", "Perfiles importar/exportar"],
  schedule: ["Scheduled connect (OFF default)", "Conexión programada (OFF)"],
} as const;
