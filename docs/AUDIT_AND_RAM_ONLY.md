# Audit prep, RAM-only, anonymous payments (v0.2.7 research)

## Kill-switch proof harness
In-app harness (Settings → Proof & privacy pack) with exportable JSON. Verdict is
GATED until the WFP kill switch is ungated and every step passes on Windows —
it cannot fake-pass. Steps: baseline IP change, kill tunnel, DNS, IPv6,
reboot-before-login, LAN, recovery.

## Split-tunnel enforcement design
WFP ALE_AUTH_CONNECT V4+V6 filters keyed by ALE_APP_ID, transactional install,
read-back verify, cleanup by Wicked GUIDs only. Include mode: listed apps via
tunnel LUID, default direct. Exclude mode: listed apps direct, default
block-except-tunnel. Plan generator in `src/lib/enhance5.ts`; enforcement gated.

## DAITA-like padding
Inspired by Mullvad DAITA (Maybenot): pad packets to size buckets + chaff at a
steady rate to hide traffic shape. Light = buckets + 2 chaff/s; Strong =
constant 1400B + 20 chaff/s. Real protection needs server-side support;
client-only is partial. Overhead estimator in app.

## Post-quantum PSK
Stock WireGuard handshake is not quantum-resistant. Mullvad-style fix: ML-KEM
key exchange with the server deriving a WireGuard PresharedKey, rotated at
least every 24h, unique per device. Rotation tracker + snippet validator in app.

## Audit prep
Threat model, no-logs architecture, reproducible builds, SBOM, signed releases,
pen-test scope, disclosure policy, kill-switch proof, CI leak tests,
lawyer-reviewed privacy policy. Score in app; external audit only makes sense
after real servers + paying users fund it.

## RAM-only servers
Signed read-only image, tmpfs, no swap, volatile journal, per-boot keys in RAM,
reboot on config change. Checker: `server/ram-only/check.sh` (read-only).

## Anonymous payments
Cash by mail (highest anonymity, manual), Monero (high, volatility), Bitcoin
(pseudonymous), gift cards/vouchers (fees/fraud), card/PayPal/Stripe (no
anonymity, best conversion). Keep payment identity separate from the anonymous
account number either way. Nothing is open yet — payments remain placeholder.

## Mobile companion PWA
`site/mobile/` — installable, offline shell, config import/download/share with
script-hook refusal. Cannot tunnel by itself; native iOS NetworkExtension /
Android VpnService app is the real mobile path, funded by sales.

## Full admin panel (priority, v0.2.7)
`site/admin.html` + backend: `GET /admin/users?status=&plan=&q=`,
`POST /admin/action` (approve, deny, suspend, reactivate, grant-free,
set-plan+days, start/end-trial, extend, revoke, set-note, remove-devices,
delete), `POST /admin/bulk`, `GET /admin/log`, `GET /admin/stats`.
All require `ADMIN_TOKEN` (env, timing-safe; unset = disabled). New accounts
start `pending`; denied/suspended/expired cannot register devices; trials
override base plan until expiry. Users shown as hash-prefix ids only.
In-memory until DB attached — admin grants reset on backend restart.
