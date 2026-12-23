// v0.7.3 hour-round-4 pure logic: real locations picker, favorites/
// recents ordering, auto-connect-on-startup (OFF default), notifications,
// DNS/IPv6 leak verdicts (honest, indicative), split-tunnel summary.
// No fake servers: sample directory rows are dropped, never pickable.
export type RealLocation = { id: string; city: string; country: string; code: string;
  host: string; loadPct: number | null; latencyMs: number | null; peers: number | null; status: string };
const clean = (v: unknown, n = 60) => String(v ?? "").replace(/[^\w .'-]/g, "").trim().slice(0, n);
export function parseRealDirectory(raw: unknown): RealLocation[] {
  const d = raw as { sample?: boolean; locations?: unknown[] } | null;
  if (!d || d.sample === true || !Array.isArray(d.locations)) return [];
  const out: RealLocation[] = [];
  for (const l of d.locations as Record<string, unknown>[]) {
    if (!l || l.sample === true) continue;
    const id = clean(l.id, 40).toLowerCase().replace(/\s+/g, "-");
    const host = String(l.host ?? "").trim();
    if (!id || !/^[a-zA-Z0-9.-]{1,120}$/.test(host)) continue;
    const num = (v: unknown) => typeof v === "number" && Number.isFinite(v) ? v : null;
    out.push({ id, city: clean(l.city) || "Wicked server", country: clean(l.country) || "United States",
      code: clean(l.code, 3).toUpperCase() || "US", host,
      loadPct: num(l.loadPct), latencyMs: num(l.latencyMs), peers: num(l.peers),
      status: clean(l.status, 20) || "unknown" });
  }
  return out;
}
export function sortLocations(rows: RealLocation[], favorites: string[], recents: string[]): RealLocation[] {
  const rank = (r: RealLocation) => favorites.includes(r.id) ? 0 : recents.includes(r.id) ? 1 : 2;
  return [...rows].sort((a, b) => rank(a) - rank(b)
    || (a.loadPct ?? 50) - (b.loadPct ?? 50) || (a.latencyMs ?? 999) - (b.latencyMs ?? 999));
}
export function bestLocation(rows: RealLocation[]): RealLocation | null {
  return sortLocations(rows, [], [])[0] ?? null;
}
// Auto-connect on startup: explicit toggle, OFF by default, once per launch,
// only when a saved tunnel or account exists — never surprises the user.
export function autoConnectDecision(o: { enabled: boolean; phase: string; hasSaved: boolean; accountSaved: boolean; tried: boolean }): boolean {
  return o.enabled === true && !o.tried && o.phase === "disconnected" && (o.hasSaved || o.accountSaved);
}
export function notificationForPhase(prev: string, next: string, es = false): string | null {
  if (prev === next) return null;
  if (next === "connected") return es ? "Conectado — túnel activo" : "Connected — tunnel up";
  if (next === "faulted") return es ? "Problema de conexión" : "Connection issue";
  if (next === "disconnected" && (prev === "connected" || prev === "faulted"))
    return es ? "Desconectado — tráfico no protegido" : "Disconnected — traffic not protected";
  return null;
}
export type LeakVerdict = { status: "pass" | "leak" | "unknown"; detail: string };
// DNS: config DNS lives inside the tunnel, so if the observed exit IP is
// the Wicked server while connected, DNS answers come through the tunnel.
// Indicative, said plainly — a browser cannot see the system resolver.
export function dnsLeakVerdict(o: { connected: boolean; exitIp: string | null; serverIp: string }, es = false): LeakVerdict {
  if (!o.exitIp) return { status: "unknown", detail: es ? "Sin respuesta del servidor — nada probado." : "No answer from the server — nothing proven." };
  if (!o.connected) return { status: "unknown", detail: es ? "Conecta primero y corre la prueba otra vez." : "Connect first, then run the check again." };
  return o.exitIp === o.serverIp
    ? { status: "pass", detail: es ? "Tu salida es el servidor Wicked; el DNS del túnel responde dentro. Indicativo, no absoluto." : "Your exit is the Wicked server; tunnel DNS answers inside it. Indicative, not absolute." }
    : { status: "leak", detail: es ? "Tu salida NO es el servidor Wicked — posible fuga. Desconecta y reconecta." : "Your exit is NOT the Wicked server — possible leak. Disconnect and reconnect." };
}
export function ipv6LeakVerdict(o: { connected: boolean; v6Exit: string | null }, es = false): LeakVerdict {
  if (!o.connected) return { status: "unknown", detail: es ? "Conecta primero y corre la prueba otra vez." : "Connect first, then run the check again." };
  if (!o.v6Exit) return { status: "pass", detail: es ? "Sin salida IPv6 observada — nada se filtra por IPv6 ahora." : "No IPv6 exit observed — nothing leaking over IPv6 right now." };
  return { status: "leak", detail: es ? "Salida IPv6 fuera del túnel detectada — el túnel es IPv4. Activa el kill switch o desactiva IPv6." : "IPv6 exit outside the tunnel detected — the tunnel is IPv4. Enable the kill switch or disable IPv6." };
}
export function splitSummary(mode: string, apps: string[], es = false): string {
  if (mode === "off" || !apps.length) return es ? "Todo el tráfico por la VPN (recomendado)." : "All traffic through the VPN (recommended).";
  return mode === "include"
    ? (es ? `Solo ${apps.length} app(s) por la VPN — el resto sale directo.` : `Only ${apps.length} app(s) through the VPN — the rest goes direct.`)
    : (es ? `Todo por la VPN excepto ${apps.length} app(s).` : `Everything through the VPN except ${apps.length} app(s).`);
}
export function salesSummary(s: { mrrEstimateUsd?: number; payingUsers?: number; trials?: number; totalUsers?: number; conversionPct?: number } | null, es = false): string {
  if (!s) return es ? "Sin datos de ventas aún." : "No sales data yet.";
  return `$${(s.mrrEstimateUsd ?? 0).toFixed(2)}/mo MRR · ${s.payingUsers ?? 0} paying · ${s.trials ?? 0} trials · ${s.conversionPct ?? 0}% conversion`;
}
