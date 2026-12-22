# Security trackers & alerts (v0.3.0)

John gets notified in the admin panel when someone probes or tries to get in without access.

## What is tracked
- Failed account verify / device / access-token attempts (`access-denied`, `token-invalid`)
- Token tampering (bad signature) — instant alert
- Admin login + 2FA failures (`admin-login-fail`)
- Rate-limit hits
- **Honeypot** paths no real client uses: `/admin/login`, `/.env`, `/wp-admin`, `/config`, `/account/free`, `/debug` — any hit = instant alert, fake 404
- **Device churn**: ≥4 distinct devices for one account in 10 min
- **IP velocity**: one account tried from ≥3 IPs in 10 min

## Multiple attempts → lockout
5 failures of the same kind from one IP in 10 minutes → `multiple-attempts` alert +
15-minute lockout on `/account/*` (429). Admin can unlock early (`POST /admin/security/unlock`).

## Admin panel
🚨 Security alerts feed: unacknowledged badge, per-alert Acknowledge, Acknowledge all,
events-by-kind, active lockouts. API: `GET /admin/security`, `POST /admin/security/ack`,
`/ack-all`, `/unlock` (admin token required; viewer read-only).

## Notifications
**OFF by default.** Toggle in admin panel → alerts queue to the outbox
(real sending needs SMTP/webhook wiring, not faked).

## Privacy
IPs and devices are stored only as salted SHA-256 hash prefixes. Account numbers
are never stored or shown. Events cap 2000, alerts cap 500, persisted via `DATA_FILE`.
