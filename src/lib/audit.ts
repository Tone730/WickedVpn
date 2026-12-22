// v0.5.1 completeness audit: everything code can close is listed as done
// with where it lives; everything else is named as real-world proof, never
// dressed up as finished. Stale UI copy that contradicted shipped features
// was removed in this release and is guarded by tests.
export const V051 = "0.5.1";
export const CODE_COMPLETE = [
  { area: "Real tunnel", what: "Bundled WireGuard, handshake-verified, assigned-server one-click, home server, port forwarding", where: "Settings → Real tunnel / Home server" },
  { area: "Methods", what: "WireGuard, AmneziaWG, OpenVPN, IKEv2, SSTP, Tor+bridges, WARP official client, Shadowsocks/Xray/Hysteria engines (pinned)", where: "Settings → Methods / IP-hiding layers" },
  { area: "Free routes", what: "Proton/Windscribe/hide.me config import, home server, backup fallback chain (OFF default)", where: "Settings → Free routes / Backup" },
  { area: "Map + IP hiding", what: "Before/after IP pins, HIDDEN only when IP actually changed, privacy score from proven checks", where: "Overview / Locations" },
  { area: "Admin + access", what: "Approve/deny/free/plans/trials, servers, revenue, 2FA, alerts/lockouts; deny kills token+peer+port-forward", where: "site/admin.html + backend" },
  { area: "No-data legal", what: "Numbered accounts only, personal fields rejected, retention pruning, transparency, warrant canary, legal drafts", where: "docs/legal + /transparency" },
  { area: "Payments", what: "Stripe/PayPal webhooks verified, auto grant/revoke — OFF until John's accounts/env/links", where: "docs/PAYMENTS_HEALTH_SUPPORT.md" },
  { area: "Desktop shell", what: "Logo everywhere, tray, notifications, launch-on-startup (all OFF by default, wired in v0.5.1)", where: "Settings → Preferences" },
  { area: "Deploy", what: "One-click server+backend install, systemd, cron sync, backup, Caddy HTTPS, docker-compose, Render", where: "server/deploy" },
];
export const REAL_WORLD_BLOCKERS = [
  "Install the current EXE on John's PC: UI renders, tunnel connects, IP pin moves (Settings → Milestone self-test + diagnostics export prove it)",
  "First real server: home PC port-forward (free, no card) or a VPS with UDP open, added in Admin",
  "Backend deployed live with ADMIN_TOKEN + DATA_FILE + signing key + domain/TLS",
  "Kill-switch proof harness PASS on Windows, then benchmark vs Mullvad — keep paying $5/mo until both pass",
  "Stripe/PayPal accounts + checkout links + a real test purchase before charging anyone",
  "Lawyer review of legal drafts (operator identity / governing law still blank), code signing, independent audit",
  "Native Android/iOS apps (need John's developer accounts); PWA companion cannot tunnel",
];
export const STALE_COPY_REMOVED = [
  "No connection can be established yet",
  "NOT IMPLEMENTED",
  "Do not rely on this prototype",
  "OS-level actions are not wired up yet",
  "tunnel unavailable",
  "No engine telemetry is available until the Windows service is integrated",
];
export function auditSummary() {
  return {
    version: V051,
    codeComplete: CODE_COMPLETE.length,
    realWorldBlockers: REAL_WORLD_BLOCKERS.length,
    verdict: "CODE-COMPLETE BETA — not launchable/sellable until the real-world blockers pass",
    note: "Merged code is not proof on John's PC. Keep Mullvad until install + tunnel + kill-switch + benchmark all pass there.",
  };
}
const S: Record<string, [string, string]> = {
  title: ["v0.5.1 completeness audit", "Auditoría de integridad v0.5.1"],
  done: ["Done in code", "Hecho en código"],
  blockers: ["Still needed (real world, not code)", "Aún falta (mundo real, no código)"],
};
export const t051 = (lang: string, k: string) => S[k]?.[lang === "es" ? 1 : 0] ?? k;
