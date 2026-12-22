# v0.5.1 — Completeness audit ("what else we missing, get this complete")

## Verdict
**Code-complete beta.** Everything that can be closed in code is in the repo
and tested. What remains is real-world proof and accounts/servers only John
can provide — listed below, not dressed up as done. Keep Mullvad ($5/mo)
until install + tunnel + kill-switch + benchmark pass on John's PC.

## Audit findings fixed in v0.5.1
1. **Stale UI copy contradicted shipped features** (the app undersold and
   misled): Locations said "No connection can be established yet", Security
   cards all said "NOT IMPLEMENTED" with a "do not rely on this prototype"
   warning, Settings said "OS-level actions are not wired up yet", Overview
   said "tunnel unavailable / no engine telemetry". All replaced with honest
   per-feature status (proven / experimental / opt-in / preference-only) and
   guarded by `electron/test/audit.test.mjs` so it cannot creep back.
2. **Launch on startup was a dead toggle** — now wired end to end
   (UI → preload → `app.setLoginItemSettings`), OFF by default, read back
   from the OS.
3. **Settings backup was broken** — it read `wicked-settings`, a key nothing
   writes (real key: `wicked.preferences`), so exports were empty; import
   validated but never applied. Both fixed.
4. **Diagnostics toggle honesty** — labeled preference-only; no diagnostics
   are sent in this build, on or off.
5. **In-app audit panel** (Settings → v0.5.1 completeness audit, EN/ES):
   code-complete areas with where they live + the real-world blockers.

## Done in code (through v0.5.1)
Real WireGuard tunnel (bundled, handshake-verified, assigned-server +
home-server + port forwarding), AmneziaWG/OpenVPN/IKEv2/SSTP, Tor+bridges,
WARP official-client, Shadowsocks/Xray/Hysteria engines (pinned), free-route
importers + backup chain, map/IP-hide verification, full admin panel with
approve/deny/free/plans/trials + security alerts, access enforcement
(deny kills token+peer+forward), payment webhooks (OFF until configured),
Mullvad-style no-data pack, deploy pack, logo everywhere, EN/ES.

## Still missing — real world, not code (owner: John / outside world)
- [ ] Install current EXE on John's PC; UI renders; tunnel connects; IP pin
      moves. Proof: Settings → Milestone self-test + diagnostics export.
- [ ] First real server (home port-forward = free/no-card, or VPS + UDP),
      added in Admin. Until then sample locations never tunnel.
- [ ] Backend deployed live (ADMIN_TOKEN, DATA_FILE, signing key, domain/TLS).
- [ ] Kill-switch proof harness PASS on Windows; benchmark vs Mullvad.
- [ ] Stripe/PayPal + checkout links + test purchase before charging.
- [ ] Lawyer review (operator/governing law blank), code signing, audit.
- [ ] Native Android/iOS apps (developer accounts); PWA cannot tunnel.
