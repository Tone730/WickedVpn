// v0.7.2 hour-round-2 pure logic: real speed math, update compare,
// kill-switch proof verdict, account onboarding validation, error recovery.
// No fake numbers: every value here is computed from a real measurement.
export const APP_VERSION = "0.8.10";
export const WICKED_BACKEND = "https://74-208-225-26.sslip.io";
export const RELEASES_API = "https://api.github.com/repos/Tone730/WickedVpn/releases/latest";
export const RELEASES_PAGE = "https://github.com/Tone730/WickedVpn/releases";

export function mbps(bytes: number, ms: number): number {
  if (!(bytes > 0) || !(ms > 0)) return 0;
  return Math.round(((bytes * 8) / (ms / 1000) / 1e6) * 10) / 10;
}
export function speedVerdict(downMbps: number, pingMs: number, es = false): string {
  if (!(downMbps > 0)) return es ? "Sin medición válida — inténtalo de nuevo." : "No valid measurement — try again.";
  const grade = downMbps >= 100 ? (es ? "excelente" : "excellent")
    : downMbps >= 50 ? (es ? "muy buena" : "very good")
    : downMbps >= 25 ? (es ? "buena para streaming 4K" : "good for 4K streaming")
    : downMbps >= 10 ? (es ? "correcta para HD" : "fine for HD")
    : (es ? "lenta — prueba un servidor más cercano" : "slow — try a nearer server");
  return `${downMbps} Mbps · ${Math.round(pingMs)} ms — ${grade}.`;
}
export function compareVersions(a: string, b: string): number {
  const pa = String(a).replace(/^v/, "").split(".").map(n => parseInt(n, 10) || 0);
  const pb = String(b).replace(/^v/, "").split(".").map(n => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
  }
  return 0;
}
export function updateVerdict(current: string, latestTag: string | null, es = false):
  { state: "unknown" | "current" | "available"; text: string } {
  if (!latestTag) return { state: "unknown",
    text: es ? "No se pudo comprobar (sin conexión o sin versión publicada)."
             : "Could not check (offline, or no release published yet)." };
  if (compareVersions(latestTag, current) > 0) return { state: "available",
    text: es ? `Actualización disponible: ${latestTag} (tienes ${current}).`
             : `Update available: ${latestTag} (you have ${current}).` };
  return { state: "current",
    text: es ? `Estás al día (${current}).` : `You are up to date (${current}).` };
}
// Kill-switch proof: PASS only when policy read-back is active AND a real
// fetch fails while tunnel is down. Anything else is honest NOT PROVEN.
export function killProofVerdict(i: { policyActive: boolean | null; fetchBlocked: boolean | null }, es = false):
  { pass: boolean; text: string } {
  if (i.policyActive === null || i.fetchBlocked === null)
    return { pass: false, text: es ? "Aún no probado en esta PC." : "Not proven on this PC yet." };
  if (i.policyActive && i.fetchBlocked)
    return { pass: true, text: es ? "PRUEBA SUPERADA: política activa y el tráfico se bloqueó sin túnel."
                                   : "PROOF PASS: policy active and traffic was blocked with the tunnel down." };
  return { pass: false, text: es
    ? `NO SUPERADA: política ${i.policyActive ? "activa" : "inactiva"}, tráfico ${i.fetchBlocked ? "bloqueado" : "NO bloqueado"}. Mantén Mullvad.`
    : `NOT PASSED: policy ${i.policyActive ? "active" : "inactive"}, traffic ${i.fetchBlocked ? "blocked" : "NOT blocked"}. Keep Mullvad.` };
}
export function validNewAccount(r: any): { ok: boolean; number: string } {
  const number = String(r?.accountNumber ?? r?.number ?? "").replace(/\D/g, "");
  return { ok: Boolean(r?.ok) && /^\d{16}$/.test(number), number };
}
export function formatAccount(number: string): string {
  return String(number).replace(/\D/g, "").replace(/(\d{4})(?=\d)/g, "$1 ");
}
// Error recovery: map a failure to the ONE next action, never a dead end.
export function recoveryAction(code: string | undefined, es = false): string {
  const c = String(code || "").toUpperCase();
  if (c.includes("SERVICE")) return es ? "Reinicia la PC o reinstala Wicked; el servicio no responde."
    : "Restart the PC or reinstall Wicked; the service is not responding.";
  if (c.includes("ACCOUNT") || c.includes("PLAN") || c.includes("PENDING"))
    return es ? "Tu cuenta necesita aprobación/plan en el panel admin, luego CONECTAR otra vez. Si tu prueba expiró, Ajustes → Olvidar túnel guardado crea una cuenta nueva al conectar."
              : "Your account needs approval/plan in the admin panel, then tap CONNECT again. If your trial expired, Settings → Forget saved tunnel makes CONNECT create a fresh account.";
  if (c.includes("BACKEND") || c.includes("NETWORK") || c.includes("UNREACHABLE"))
    return es ? "Revisa tu internet y reintenta; el servidor Wicked no respondió."
              : "Check your internet and retry; the Wicked server did not answer.";
  if (c.includes("HANDSHAKE") || c.includes("TIMEOUT"))
    return es ? "El túnel no completó el handshake: reintenta; si sigue, prueba otra red (UDP puede estar bloqueado)."
              : "Tunnel handshake did not complete: retry once; if it persists, UDP 51820 is likely blocked by the server cloud firewall (IONOS default allows only TCP 22/80/443/8443/8447 — add an inbound UDP 51820 rule in the IONOS panel, then CONNECT again).";
  return es ? "Reintenta una vez; si vuelve a fallar, el error exacto está arriba."
            : "Retry once; if it fails again, the exact error is shown above.";
}
