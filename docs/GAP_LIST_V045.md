# Wicked VPN — what we still need (gap list, v0.4.5)

Code is deep; the remaining blockers are mostly real-world proof and
accounts, not features. Same list shows in-app (Settings → More methods).

## Methods added in v0.4.5
- **OpenVPN** — official community 2.7.10 MSI extracted in CI (SHA-256
  pinned), bundled WinTun driver, `--script-security 0` forced, script/
  plugin hooks and TAP/DCO-forcing configs refused. Ready only when
  OpenVPN logs `Initialization Sequence Completed`.
- **AmneziaWG** — official 2.0.1 MSI extracted in CI (SHA-256 pinned),
  Jc/Jmin/Jmax/S1/S2/H1–H4 validated, tunnel service installed like
  WireGuard, ready only with a real nonzero handshake.
- **IKEv2 / SSTP** — Windows native RAS (`Add-VpnConnection` + `rasdial`
  via fixed-path PowerShell). Password rides the child environment, never
  the command line, never stored/logged. Needs a server cert Windows
  trusts + login John owns.

Bundled engine ≠ tunnel. Every method needs a real server/config and an
IP-pin check before anyone calls it connected or cancels Mullvad.

## Still needed (owner → blocks)
1. **EXE install proof on John's PC** (John) → everything. Post-black-screen
   versions still unconfirmed rendering/connecting; IP pin move unproven.
2. **Workflow re-paste** (John, whole file) → Tor/engines/OpenVPN/AmneziaWG
   actually bundling into the EXE. Muse cannot push workflow files.
3. **First real server** (John+Muse): home port-forward (free/residential)
   or ~$5/mo VPS → Wicked locations, assigned connect, selling.
4. **Backend deployed** with `ADMIN_TOKEN`/`DATA_FILE`/`ACCESS_PRIVATE_KEY_B64`
   + domain/TLS (John secrets) → admin live, grants/alerts, sign-in.
5. **Kill-switch Windows proof** (John's PC) → Mullvad-level leak claim.
6. **Benchmark vs Mullvad passes** → cancelling the $5/mo.
7. **Stripe/PayPal + checkout + webhook secrets, test purchase** (John) →
   charging anyone.
8. **Lawyer review** of legal drafts, operator/governing law (John) → paid launch.
9. **Code-signing cert** (John, paid) → no SmartScreen warning.
10. **Independent audit** (sales-funded) → marketed no-logs claims.
11. **Android/iOS + extension** (sales-funded) → mobile users.

## Rules that never change
- No fake locations/speeds/users/sales. Automation OFF by default.
- Third-party free routes = own use only, never sellable.
- No traffic/DNS/IP logging; anonymous numbered accounts only.
