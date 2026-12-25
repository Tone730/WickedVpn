// v0.5.4: tunnel health + gaming probe stats — measured only, never faked.
// Adapter-system health monitoring: a tunnel counts as protecting you only
// when a real before/after IP check shows the exit IP moved. Unknown input
// stays unknown; no sample data is ever invented.
export interface ProbeStats {
  sent: number; received: number; lossPct: number | null;
  avgMs: number | null; jitterMs: number | null; minMs: number | null; maxMs: number | null;
  grade: "unknown" | "excellent" | "good" | "playable" | "poor";
  note: string;
}
/** samples: measured round-trip ms, null = lost/timed out probe. */
export function probeStats(samples: (number | null)[]): ProbeStats {
  const clean = (samples ?? []).filter(s => s === null || (typeof s === "number" && Number.isFinite(s) && s >= 0));
  const got = clean.filter((s): s is number => typeof s === "number");
  const sent = clean.length, received = got.length;
  if (sent < 3 || received === 0)
    return { sent, received, lossPct: sent ? Math.round(((sent - received) / sent) * 100) : null,
      avgMs: null, jitterMs: null, minMs: null, maxMs: null, grade: "unknown",
      note: "Not enough measured probes (need 3+) — gaming quality unknown, not guessed. Run the probe while connected." };
  const avg = got.reduce((a, b) => a + b, 0) / received;
  const jitter = received > 1
    ? got.slice(1).reduce((a, b, i) => a + Math.abs(b - got[i]), 0) / (received - 1) : 0;
  const lossPct = Math.round(((sent - received) / sent) * 1000) / 10;
  const grade = avg <= 40 && jitter <= 5 && lossPct === 0 ? "excellent"
    : avg <= 80 && jitter <= 15 && lossPct <= 1 ? "good"
    : avg <= 150 && jitter <= 30 && lossPct <= 5 ? "playable" : "poor";
  return { sent, received, lossPct, avgMs: Math.round(avg * 10) / 10,
    jitterMs: Math.round(jitter * 10) / 10, minMs: Math.min(...got), maxMs: Math.max(...got),
    grade, note: `Measured: ${received}/${sent} probes, avg ${Math.round(avg)} ms, jitter ${Math.round(jitter)} ms, loss ${lossPct}%. No FPS/ping claim beyond these numbers.` };
}

export type HealthVerdict = "protected" | "degraded" | "not-protected" | "unknown";
export interface HealthInput {
  beforeIp: string | null; afterIp: string | null;
  afterCountry?: string | null; handshakeAgeSec?: number | null;
  dnsInside?: boolean | null;
}
export function tunnelHealth(h: HealthInput): { verdict: HealthVerdict; lines: string[] } {
  const lines: string[] = [];
  if (!h.beforeIp || !h.afterIp) {
    lines.push("Save your IP before connecting, connect a tunnel, then check again — verdict needs both real lookups.");
    return { verdict: "unknown", lines };
  }
  if (h.beforeIp === h.afterIp) {
    lines.push(`Exit IP did NOT move — it still matches your real IP (hidden) — this tunnel is not hiding your IP right now. Do not rely on it.`);
    return { verdict: "not-protected", lines };
  }
  lines.push(`Exit IP moved${h.afterCountry ? ` to ${h.afterCountry}` : ""} — traffic is leaving through the tunnel exit.`);
  let verdict: HealthVerdict = "protected";
  if (typeof h.handshakeAgeSec === "number") {
    if (h.handshakeAgeSec > 180) { verdict = "degraded"; lines.push(`Last handshake ${Math.round(h.handshakeAgeSec)}s ago (>180s = stale) — tunnel may be dead even though the IP moved earlier.`); }
    else lines.push(`Handshake fresh (${Math.round(h.handshakeAgeSec)}s ago).`);
  } else lines.push("Handshake age not measured here — check status above; IP move alone is not a kill-switch proof.");
  if (h.dnsInside === false) { verdict = "degraded"; lines.push("DNS is resolving outside the tunnel — DNS leak. Fix DNS before sensitive use."); }
  else if (h.dnsInside === true) lines.push("DNS resolves inside the tunnel.");
  lines.push("Kill switch still needs its Windows proof PASS — keep Mullvad until that + benchmark pass on this PC.");
  return { verdict, lines };
}

const S15 = {
  en: { health: "Tunnel health check (real IP move)", saveBefore: "Save my IP before connecting",
    checkNow: "Check IP now + verdict", probing: "Checking…",
    note: "Lookup only when you press — the lookup service sees the IP being checked. Before IP is kept only in this panel." },
  es: { health: "Revisión de salud del túnel (IP real)", saveBefore: "Guardar mi IP antes de conectar",
    checkNow: "Revisar IP ahora + veredicto", probing: "Revisando…",
    note: "Consulta solo cuando presionas — el servicio ve la IP revisada. La IP previa queda solo en este panel." },
} as const;
export const t15 = (lang: string, k: keyof typeof S15.en) => (S15 as any)[lang]?.[k] ?? S15.en[k];
