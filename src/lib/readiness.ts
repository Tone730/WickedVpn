// v0.4.3 full-use readiness: setup wizard logic, friendly error states,
// backend/server validation, launch-gap audit. Pure logic, tested.
// Honest rule: a step is "done" only when a real check proved it.
export type StepState = "done" | "todo" | "blocked" | "unknown";
export interface SetupStep { id: string; title: string; titleEs: string; how: string; howEs: string; }
export const SETUP_STEPS: SetupStep[] = [
  { id: "app", title: "Install the app (EXE)", titleEs: "Instala la app (EXE)",
    how: "Download WickedVpn-Setup from GitHub Actions, install over the old copy. Logo icon = right build.",
    howEs: "Descarga WickedVpn-Setup de GitHub Actions e instala sobre la copia vieja." },
  { id: "account", title: "Create your anonymous account", titleEs: "Crea tu cuenta anónima",
    how: "Settings → Account: generate a 16-digit number. No name/email/password — save the number, it IS the account.",
    howEs: "Ajustes → Cuenta: genera un número de 16 dígitos. Sin nombre/correo/clave — guárdalo, ES la cuenta." },
  { id: "backend", title: "Backend online", titleEs: "Backend en línea",
    how: "Deploy server/backend (docs/FULL_USE_GUIDE.md), paste its https URL below, tap Check. Health must answer.",
    howEs: "Despliega server/backend, pega su URL https abajo y toca Comprobar." },
  { id: "server", title: "First real server", titleEs: "Primer servidor real",
    how: "Home PC (free, port-forward UDP 51820) or a VPS: run server/deploy/one-click.sh, add it in Admin → Servers with its WireGuard public key.",
    howEs: "PC de casa (gratis, abre UDP 51820) o un VPS: corre one-click.sh y agrégalo en Admin → Servidores." },
  { id: "approve", title: "Approve your account", titleEs: "Aprueba tu cuenta",
    how: "Admin panel → Users → approve + grant Free/plan/trial. Denied/pending accounts cannot connect — by design.",
    howEs: "Panel Admin → Usuarios → aprueba y da Free/plan/prueba." },
  { id: "connect", title: "Connect + verify IP moved", titleEs: "Conecta y verifica la IP",
    how: "Settings → Real tunnel → Connect. Then Overview → Check my IP: pin must move to the server. Same IP = not hidden, we say so.",
    howEs: "Ajustes → Túnel real → Conectar. Luego comprueba tu IP: el pin debe moverse." },
  { id: "benchmark", title: "Benchmark vs Mullvad", titleEs: "Compara con Mullvad",
    how: "Run the benchmark checklist (speed/leak/reconnect). Keep paying Mullvad until every row passes on your PC.",
    howEs: "Corre la lista de comparación. Sigue con Mullvad hasta que todo pase en tu PC." },
];
export interface ReadinessInput {
  desktopBridge: boolean; backendUrl: string; backendHealth: boolean | null;
  directoryReal: boolean | null; accountVerified: boolean | null;
  accountActive: boolean | null; connected: boolean; ipMoved: boolean | null;
}
export function readiness(input: ReadinessInput): { steps: Record<string, StepState>; percent: number; next: string; verdict: string } {
  const steps: Record<string, StepState> = {
    app: input.desktopBridge ? "done" : "todo",
    account: input.accountVerified ? "done" : input.accountVerified === false ? "blocked" : "unknown",
    backend: !input.backendUrl ? "todo" : input.backendHealth ? "done" : input.backendHealth === false ? "blocked" : "unknown",
    server: input.directoryReal ? "done" : input.directoryReal === false ? "todo" : "unknown",
    approve: input.accountActive ? "done" : input.accountActive === false ? "blocked" : "unknown",
    connect: input.connected && input.ipMoved ? "done" : input.connected ? "unknown" : "todo",
    benchmark: "unknown", // only John's PC run can prove it — never auto-passed
  };
  const ids = SETUP_STEPS.map(s => s.id).filter(id => id !== "benchmark");
  const done = ids.filter(id => steps[id] === "done").length;
  const percent = Math.round((done / ids.length) * 100);
  const next = ids.find(id => steps[id] !== "done") ?? "benchmark";
  const verdict = percent === 100
    ? "Full-use path proven except the Mullvad benchmark — run it before cancelling anything."
    : `Not full-use yet: ${done}/${ids.length} proven. Next: ${SETUP_STEPS.find(s => s.id === next)?.title}.`;
  return { steps, percent, next, verdict };
}
export function validateBackendUrl(raw: string): { ok: boolean; url: string; error?: string; warning?: string } {
  const url = String(raw ?? "").trim().replace(/\/$/, "");
  if (!url) return { ok: false, url, error: "Paste the backend URL first." };
  let u: URL; try { u = new URL(url); } catch { return { ok: false, url, error: "That is not a valid URL." }; }
  if (!/^https?:$/.test(u.protocol)) return { ok: false, url, error: "Backend URL must start with https:// (http only for localhost testing)." };
  if (u.username || u.password) return { ok: false, url, error: "Remove credentials from the URL — never put secrets in it." };
  const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(u.hostname);
  if (u.protocol === "http:" && !local)
    return { ok: true, url, warning: "Plain http: account numbers travel unencrypted. Use https (domain + TLS) before real users." };
  return { ok: true, url };
}
// Friendly error states: every failure says what happened + the one next action.
const ERRORS: [RegExp, string, string][] = [
  [/pending/i, "Your account is waiting for approval.", "Ask the admin (John) to approve it in Admin → Users, then retry."],
  [/denied|suspended|revoked/i, "Access was denied/revoked by the admin.", "Only the admin can restore it. No workaround — by design."],
  [/expired/i, "Your plan/trial expired.", "Renew, or ask admin for a trial/grant."],
  [/device limit/i, "Device limit reached for your plan.", "Remove an old device or upgrade the plan."],
  [/no.*server|unprovisioned|not provisioned/i, "No real server is provisioned yet.", "Add a server in Admin → Servers (host + WireGuard public key), or use Home server / a free config import."],
  [/handshake/i, "Tunnel started but no handshake — server unreachable.", "Check UDP port-forward/firewall on the server and that peer-sync ran (~1 min), then retry."],
  [/locked|too many/i, "Too many failed attempts — temporarily locked out.", "Wait for the lockout to expire; admin can unlock in Admin → Security."],
  [/bridge unavailable|install the exe/i, "Desktop service not reachable.", "Install/open the EXE build — the browser preview cannot tunnel."],
  [/failed to fetch|networkerror|load failed/i, "Backend unreachable.", "Check the backend URL and that the backend is deployed/awake (free tiers sleep)."],
  [/kill switch/i, "Kill switch is not proven yet, so it stays off.", "Connect still works; if the tunnel drops traffic may leak until the Windows proof passes."],
];
export function friendlyError(raw: string): { what: string; next: string } {
  const s = String(raw ?? "");
  for (const [re, what, next] of ERRORS) if (re.test(s)) return { what, next };
  return { what: s.slice(0, 160) || "Something failed.", next: "No tunnel was faked. Retry once; if it repeats, open a support ticket with this message." };
}
// First-server validation for the wizard/admin handoff.
export function validateFirstServer(s: { host?: string; port?: number; publicKey?: string; city?: string; country?: string }):
  { ok: boolean; errors: string[] } {
  const errors: string[] = [];
  const host = String(s.host ?? "").trim();
  if (!host || /\s/.test(host) || host.includes("://")) errors.push("host must be a bare IP or domain (no https://, no spaces)");
  if (/^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host))
    errors.push("host is a private LAN IP — outside users cannot reach it; use your public IP/DDNS");
  const port = Number(s.port ?? 51820);
  if (!Number.isInteger(port) || port < 1 || port > 65535) errors.push("port must be 1-65535 (default 51820/udp)");
  if (!/^[A-Za-z0-9+/]{43}=$/.test(String(s.publicKey ?? "").trim()))
    errors.push("WireGuard public key must be 44-char base64 ending in = (from the server, never a private key)");
  if (!String(s.city ?? "").trim() || !String(s.country ?? "").trim())
    errors.push("city + country required — label the real location, never fake it");
  return { ok: errors.length === 0, errors };
}
// Backend env checklist: required vs optional, no secret values ever.
export const BACKEND_ENV: { name: string; required: boolean; why: string }[] = [
  { name: "ADMIN_TOKEN", required: true, why: "Super-admin panel access. Long random, env only." },
  { name: "DATA_FILE", required: true, why: "Persistence path — without it grants reset on restart." },
  { name: "ACCESS_PRIVATE_KEY_B64", required: true, why: "Stable access-token signing key across restarts." },
  { name: "PORT", required: false, why: "Listen port (default 8080; host usually sets it)." },
  { name: "ADMIN_TOTP_SECRET", required: false, why: "Admin 2FA for writes." },
  { name: "DISCORD_WEBHOOK_URL", required: false, why: "Security alerts to Discord (toggle OFF by default)." },
  { name: "STRIPE_WEBHOOK_SECRET", required: false, why: "Only when payments open." },
  { name: "CANARY_STATEMENT", required: false, why: "Warrant canary text (update monthly)." },
];
export function envChecklist(present: string[]): { missingRequired: string[]; ready: boolean } {
  const have = new Set(present.map(x => x.trim().toUpperCase()));
  const missingRequired = BACKEND_ENV.filter(e => e.required && !have.has(e.name)).map(e => e.name);
  return { missingRequired, ready: missingRequired.length === 0 };
}
export const READINESS_NOTE = "Full use = app + account + backend + one real server + approval + verified IP move. Each step above is only green when a real check proved it; the Mullvad benchmark is never auto-passed.";
