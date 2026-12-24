// v0.7.2 round-3 speeds: pure math from REAL measurements only.
// Live rates come from WireGuard rx/tx byte counters; ping/jitter from
// timed /ping fetches; server load from the backend's own OS snapshot.
export type TrafficSample = { rx: number; tx: number; at: number };
export function liveRates(prev: TrafficSample | null, cur: TrafficSample):
  { downMbps: number; upMbps: number } {
  if (!prev || cur.at <= prev.at) return { downMbps: 0, upMbps: 0 };
  const sec = (cur.at - prev.at) / 1000;
  const rate = (a: number, b: number) =>
    b >= a ? Math.round(((b - a) * 8 / sec / 1e6) * 100) / 100 : 0; // counter reset -> 0, never negative/fake
  return { downMbps: rate(prev.rx, cur.rx), upMbps: rate(prev.tx, cur.tx) };
}
export function formatRate(mbps: number): string {
  if (!(mbps > 0)) return "0 Mbps";
  if (mbps < 0.01) return "<0.01 Mbps";
  if (mbps < 10) return `${mbps.toFixed(2)} Mbps`;
  return `${mbps.toFixed(1)} Mbps`;
}
export function pingStats(samples: number[]):
  { min: number; avg: number; median: number; max: number; jitter: number; count: number } | null {
  const s = samples.filter(n => Number.isFinite(n) && n >= 0);
  if (!s.length) return null;
  const avg = s.reduce((a, b) => a + b, 0) / s.length;
  let jitter = 0;
  for (let i = 1; i < s.length; i++) jitter += Math.abs(s[i] - s[i - 1]);
  if (s.length > 1) jitter /= (s.length - 1);
  const r = (n: number) => Math.round(n * 10) / 10;
  const sorted = [...s].sort((a, b) => a - b);
  const median = sorted.length % 2 ? sorted[(sorted.length - 1) / 2]
    : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2;
  return { min: r(Math.min(...s)), avg: r(avg), median: r(median), max: r(Math.max(...s)), jitter: r(jitter), count: s.length };
}
export function gamingVerdict(avgMs: number | null, jitterMs: number | null, es = false): string {
  if (avgMs === null) return es ? "Mide el ping para ver si sirve para jugar." : "Measure ping to see gaming quality.";
  const j = jitterMs ?? 0;
  if (avgMs <= 30 && j <= 5) return es ? "Excelente para jugar — ping bajo y estable." : "Excellent for gaming — low, stable ping.";
  if (avgMs <= 60 && j <= 15) return es ? "Bueno para jugar." : "Good for gaming.";
  if (avgMs <= 100) return es ? "Jugable, pero notarás retraso en shooters." : "Playable, but shooters will feel delayed.";
  return es ? "Ping alto para jugar — servidor más cercano o sin VPN para competir."
            : "High ping for gaming — nearer server, or no VPN for competitive play.";
}
export function handshakeAge(hsIso: string | null, now = Date.now(), es = false): string {
  if (!hsIso) return es ? "sin handshake aún" : "no handshake yet";
  const t = Date.parse(hsIso);
  if (!Number.isFinite(t)) return es ? "sin handshake aún" : "no handshake yet";
  const sec = Math.max(0, Math.round((now - t) / 1000));
  if (sec < 5) return es ? "handshake ahora mismo" : "handshake just now";
  if (sec < 120) return es ? `handshake hace ${sec}s` : `handshake ${sec}s ago`;
  const min = Math.round(sec / 60);
  return es ? `handshake hace ${min} min` : `handshake ${min} min ago`;
}
export function handshakeFresh(hsIso: string | null, now = Date.now()): boolean {
  const t = hsIso ? Date.parse(hsIso) : NaN;
  return Number.isFinite(t) && now - t < 180_000; // WG rekeys ~2min; older = stale tunnel
}
export type SpeedRun = { at: number; down: number; up: number; ping: number; jitter: number };
export function sanitizeHistory(raw: unknown): SpeedRun[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((r: any) => r && [r.at, r.down, r.up, r.ping, r.jitter]
      .every((n: any) => Number.isFinite(n) && n >= 0))
    .map((r: any) => ({ at: r.at, down: r.down, up: r.up, ping: r.ping, jitter: r.jitter }))
    .sort((a, b) => b.at - a.at).slice(0, 10);
}
export function pushHistory(list: SpeedRun[], run: SpeedRun): SpeedRun[] {
  return sanitizeHistory([run, ...list]);
}
export function loadVerdict(loadPct: number | null, es = false): string {
  if (loadPct === null || !Number.isFinite(loadPct)) return es ? "carga desconocida" : "load unknown";
  if (loadPct < 40) return es ? "ligero — velocidad completa" : "light — full speed";
  if (loadPct < 75) return es ? "moderado" : "moderate";
  if (loadPct < 90) return es ? "ocupado — puede ir más lento" : "busy — may run slower";
  return es ? "saturado — espera lentitud" : "saturated — expect slowdowns";
}
