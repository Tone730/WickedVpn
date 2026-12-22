// v0.4.4 task categories + smart rules + exceptions + privacy guard.
// Inspired by public CyberGhost feature descriptions (task server lists,
// Smart Rules, Exceptions, Privacy Guard, owner-operated "NoSpy"-style
// servers, token dedicated IP) — original implementation, no proprietary
// code/text/branding copied. Honest: a category label never guarantees a
// streaming service unblocks, P2P is only on servers marked p2pAllowed,
// and sample locations are never real picks.
export type ServerCategory = "general" | "streaming" | "gaming" | "torrenting" | "owner-operated";
export const CATEGORIES: { id: ServerCategory; label: string; labelEs: string; note: string; noteEs: string }[] = [
  { id: "general", label: "General", labelEs: "General", note: "Everyday browsing, ranked by load + latency.", noteEs: "Uso diario, por carga + latencia." },
  { id: "streaming", label: "Streaming", labelEs: "Streaming", note: "Servers tagged for streaming. Label ≠ unblock guarantee — services block VPN IPs; verify with the IP check after connecting.", noteEs: "Etiqueta ≠ garantía de desbloqueo; verifica la IP al conectar." },
  { id: "gaming", label: "Gaming", labelEs: "Juegos", note: "Lowest latency first, steady ping over raw speed. Nearby usually wins.", noteEs: "Menor latencia primero; cerca suele ganar." },
  { id: "torrenting", label: "Torrenting / P2P", labelEs: "Torrent / P2P", note: "Only servers explicitly marked P2P-allowed. Legal content only; port forwarding helps seeding.", noteEs: "Solo servidores marcados P2P. Contenido legal." },
  { id: "owner-operated", label: "Owner-operated", labelEs: "Operado por el dueño", note: "Servers John owns and runs himself (NoSpy concept): no third-party datacenter staff, RAM-only required. None exist until he provisions one.", noteEs: "Servidores propios de John, sin personal de terceros." },
];
export interface CatLocation {
  id: string; city: string; country: string; kind?: string; sample?: boolean;
  latencyMs?: number | null; loadPct?: number | null; latency?: number; load?: number;
  categories?: string[]; p2pAllowed?: boolean; ownerOperated?: boolean; streamingFor?: string[];
}
export function sanitizeCategories(raw: unknown): ServerCategory[] {
  const ok = new Set(CATEGORIES.map(c => c.id));
  const list = Array.isArray(raw) ? raw : [];
  const out = [...new Set(list.filter((x): x is ServerCategory => ok.has(x as ServerCategory)))];
  return out.length ? out : ["general"];
}
export function locationCategories(l: CatLocation): ServerCategory[] {
  const cats = new Set<ServerCategory>(sanitizeCategories(l.categories));
  if (l.p2pAllowed) cats.add("torrenting");
  if (l.ownerOperated || l.kind === "own") cats.add("owner-operated");
  if ((l.streamingFor ?? []).length) cats.add("streaming");
  return [...cats];
}
export function categoryScore(l: CatLocation, cat: ServerCategory): number {
  const lat = l.latencyMs ?? l.latency ?? 100, load = l.loadPct ?? l.load ?? 50;
  if (cat === "gaming") return lat * 2 + load * 0.3;          // ping is king
  if (cat === "streaming") return load * 1.5 + lat * 0.4;      // headroom for bitrate
  if (cat === "torrenting") return load + lat * 0.2;
  return load + lat * 0.5;
}
export function rankByCategory<T extends CatLocation>(locations: T[], cat: ServerCategory): { real: T[]; sample: T[]; note: string } {
  const inCat = locations.filter(l => locationCategories(l).includes(cat));
  const sort = (a: T, b: T) => categoryScore(a, cat) - categoryScore(b, cat);
  const real = inCat.filter(l => !l.sample).sort(sort);
  const sample = inCat.filter(l => l.sample).sort(sort);
  const note = real.length
    ? `${real.length} real ${cat} server(s), best first.`
    : `No real ${cat} server yet — sample rows are illustrative only, nothing to connect to. Provision a server and tag it "${cat}" in Admin.`;
  return { real, sample, note };
}

// Smart rules (CyberGhost-style automation). ALL OFF by default (John's rule:
// automation is an explicit toggle). Pure evaluation; the desktop shell
// supplies events (Wi-Fi/app/startup) — no rule fires while disabled.
export type SmartAction = "connect" | "disconnect" | "ask" | "none";
export interface SmartRules {
  enabled: boolean;
  onUnsecuredWifi: SmartAction; onSecuredWifi: SmartAction; onSavedWifi: SmartAction;
  savedSsids: string[]; onStartup: SmartAction;
  appRules: { app: string; action: SmartAction }[]; // launch app -> action
  launchAfterConnect: string; // app name to launch once connected ("" = off)
}
export const DEFAULT_SMART_RULES: SmartRules = {
  enabled: false, onUnsecuredWifi: "connect", onSecuredWifi: "none", onSavedWifi: "none",
  savedSsids: [], onStartup: "none", appRules: [], launchAfterConnect: "",
};
const ACTIONS: SmartAction[] = ["connect", "disconnect", "ask", "none"];
const act = (v: unknown, d: SmartAction): SmartAction => ACTIONS.includes(v as SmartAction) ? v as SmartAction : d;
export function sanitizeSmartRules(raw: unknown): SmartRules {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const ssids = Array.isArray(r.savedSsids) ? r.savedSsids.filter(s => typeof s === "string").map(s => s.trim().slice(0, 32)).filter(Boolean).slice(0, 20) : [];
  const apps = Array.isArray(r.appRules) ? r.appRules
    .filter(a => a && typeof a === "object" && typeof (a as any).app === "string")
    .map(a => ({ app: String((a as any).app).trim().slice(0, 80), action: act((a as any).action, "connect") }))
    .filter(a => a.app && !/[\\/]/.test(a.app)).slice(0, 20) : []; // names only, no paths
  return {
    enabled: r.enabled === true,
    onUnsecuredWifi: act(r.onUnsecuredWifi, "connect"), onSecuredWifi: act(r.onSecuredWifi, "none"),
    onSavedWifi: act(r.onSavedWifi, "none"), savedSsids: [...new Set(ssids)],
    onStartup: act(r.onStartup, "none"), appRules: apps,
    launchAfterConnect: typeof r.launchAfterConnect === "string" && !/[\\/]/.test(r.launchAfterConnect)
      ? r.launchAfterConnect.trim().slice(0, 80) : "",
  };
}
export type SmartEvent =
  | { kind: "wifi"; ssid: string; secured: boolean }
  | { kind: "startup" }
  | { kind: "app-launch"; app: string };
export function evaluateSmartRules(rules: SmartRules, ev: SmartEvent): { action: SmartAction; reason: string } {
  if (!rules.enabled) return { action: "none", reason: "Smart rules are OFF (default). Nothing auto-connects." };
  if (ev.kind === "startup") return { action: rules.onStartup, reason: "App startup rule." };
  if (ev.kind === "app-launch") {
    const hit = rules.appRules.find(a => a.app.toLowerCase() === ev.app.toLowerCase());
    return hit ? { action: hit.action, reason: `App rule for ${hit.app}.` } : { action: "none", reason: "No app rule matches." };
  }
  if (rules.savedSsids.some(s => s.toLowerCase() === ev.ssid.toLowerCase()))
    return { action: rules.onSavedWifi, reason: `Saved Wi-Fi "${ev.ssid}".` };
  return ev.secured
    ? { action: rules.onSecuredWifi, reason: "Secured Wi-Fi rule." }
    : { action: rules.onUnsecuredWifi, reason: "Unsecured/public Wi-Fi — highest-risk network, connect recommended." };
}

// Exception rules (split-tunnel bypass list). Bypass = traffic leaves OUTSIDE
// the tunnel with your real IP — every exception is a deliberate leak, labeled.
export interface ExceptionRule { type: "domain" | "app"; value: string }
export function validateException(raw: unknown): { ok: boolean; rule?: ExceptionRule; error?: string; warning: string } {
  const warning = "Exception traffic bypasses the tunnel and shows your real IP to that site/app.";
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const value = String(r.value ?? "").trim().toLowerCase();
  if (r.type === "domain") {
    if (!/^(?=.{4,253}$)([a-z0-9-]+\.)+[a-z]{2,}$/.test(value) || value.includes(".."))
      return { ok: false, error: "Domain must look like example.com (no scheme, path or port).", warning };
    return { ok: true, rule: { type: "domain", value }, warning };
  }
  if (r.type === "app") {
    if (!/^[a-z0-9][a-z0-9 _.-]{0,79}$/.test(value) || value.includes("/") || value.includes("\\"))
      return { ok: false, error: "App name only (no file path).", warning };
    return { ok: true, rule: { type: "app", value }, warning };
  }
  return { ok: false, error: "Exception type must be domain or app.", warning };
}
export function matchesException(rules: ExceptionRule[], host: string): boolean {
  const h = String(host ?? "").trim().toLowerCase().replace(/\.$/, "");
  return rules.some(r => r.type === "domain" && (h === r.value || h.endsWith("." + r.value)));
}

// Privacy guard (CyberGhost-style OS/browser privacy settings in one place).
// Guidance + local checklist only: Wicked does not silently change Windows
// settings; each item says where to flip it. Score = checked items only.
export const PRIVACY_GUARD: { id: string; title: string; titleEs: string; where: string }[] = [
  { id: "win-ad-id", title: "Windows advertising ID off", titleEs: "ID de publicidad de Windows apagado", where: "Settings → Privacy & security → General" },
  { id: "win-activity", title: "Activity history / timeline off", titleEs: "Historial de actividad apagado", where: "Settings → Privacy & security → Activity history" },
  { id: "win-location", title: "Location access off (or per-app)", titleEs: "Ubicación apagada", where: "Settings → Privacy & security → Location" },
  { id: "win-diagnostics", title: "Diagnostic data set to required only", titleEs: "Diagnósticos mínimos", where: "Settings → Privacy & security → Diagnostics & feedback" },
  { id: "browser-webrtc", title: "Browser WebRTC leak check passed", titleEs: "WebRTC sin fugas", where: "Wicked → Security → leak check; disable WebRTC in browser if it leaks" },
  { id: "browser-doh", title: "Browser secure DNS matches tunnel DNS", titleEs: "DNS seguro del navegador", where: "Browser settings → Privacy → Secure DNS (avoid a resolver outside the tunnel)" },
  { id: "dns-inside", title: "Tunnel DNS inside WireGuard config", titleEs: "DNS dentro del túnel", where: "Wicked leak audit refuses configs without in-tunnel DNS" },
  { id: "ipv6", title: "IPv6 covered (::/0) or blocked", titleEs: "IPv6 cubierto o bloqueado", where: "Wicked config prep adds ::/0; verify in leak check" },
];
export function privacyGuardScore(checked: unknown): { score: number; done: number; total: number; missing: string[] } {
  const set = new Set(Array.isArray(checked) ? checked.filter(x => typeof x === "string") : []);
  const done = PRIVACY_GUARD.filter(i => set.has(i.id));
  return { score: Math.round((done.length / PRIVACY_GUARD.length) * 100), done: done.length,
    total: PRIVACY_GUARD.length, missing: PRIVACY_GUARD.filter(i => !set.has(i.id)).map(i => i.id) };
}

// Token-based anonymous dedicated IP (CyberGhost concept): admin issues a
// one-time token tied to a dedicated server/IP; redeeming deletes the token
// record, so the token↔account link never persists. Client-side format only.
export const DEDICATED_TOKEN_RE = /^WKD-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/;
export function validDedicatedToken(raw: unknown): boolean {
  return DEDICATED_TOKEN_RE.test(String(raw ?? "").trim().toUpperCase());
}
