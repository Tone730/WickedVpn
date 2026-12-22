# Gaps closed in code — v0.4.6 (honest remainder)

John asked to add everything. Everything closable in code is now wired;
the rest physically needs his PC, a server, or accounts. No fake proof.

## Added
- **Kill switch WFP ungate path**: experimental per-connect opt-in
  (Settings → Gaps, OFF by default, consent + recovery confirmation).
  Service installs WFP policy before tunnel, re-installs with verified
  adapter LUID, read-back must say Installed, real handshake required
  either way, status reports `KillSwitchActive`. Recovery button /
  Disconnect removes only Wicked-owned filters and verifies absent.
  Global ungate + leak-proof claim still require proof-harness PASS.
- **Install-proof diagnostics export**: one tap exports redacted JSON
  (render/connected/handshake/IP-moved verdict; IPs/keys/account removed).
- **Benchmark automation**: latency samples + IP/DNS/reconnect/kill-switch/
  locations scoring vs Mullvad bar; unknown/failed = keep Mullvad.
- **First-server provisioning**: `provision-first-server.sh` (dry-run mode),
  `verify-server.sh` (health + public key for Admin), in-app plan generator.
- **Backend deploy automation**: `deploy-backend.sh` (update, restart,
  health-check, rollback), `enable-https.sh` (Caddy + domain).

## Still needs John / real world
1. Install EXE, connect, export diagnostics (IP pin move proof).
2. A server: home port-forward or VPS; run provision script; open UDP.
3. Backend secrets/domain; Stripe/PayPal; lawyer; signing; audit.
4. Kill-switch proof harness on Windows before cancelling Mullvad.
