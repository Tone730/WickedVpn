# v0.4.8 — Session guard, profiles, updates

- **Session guard** (`src/lib/session.ts`): live-input decision logic.
  Exit IP == real IP → disconnect (or block if kill-switch active);
  handshake >180s → reconnect; DNS outside → warn; missing proof →
  `unknown`, never "protected". Poll faster when not protected.
- **Connection profiles**: privacy (WG+Tor), gaming, streaming,
  battery, censored-network (AmneziaWG) presets — MTU/keepalive/DNS
  inside tunnel always; secrets refused in profile objects.
- **Update checker**: semver compare, downgrade refused, major-update
  warning, never auto-installs (toggle OFF by default).
- **Config redaction** for safe diagnostics sharing.

Honest limits: guard acts on live checks (IP lookup + handshake poll)
on John's PC — logic proven by tests, live leak response unproven
until install proof. Kill switch still gated/proof-required.
