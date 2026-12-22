# Wicked VPN v0.3.1 — alert delivery, metrics, groups/invites, data limits, OIDC, backup

All alert sending is **OFF by default**. Destinations/passwords live in backend
env only and are never stored in the database or returned by any endpoint.

## Alert delivery (webhook / Discord / SMTP)
Toggles in admin panel (or `POST /admin/settings`): `webhookNotifications`,
`discordNotifications`, `emailNotifications`, `securityNotifications`.
Env: `ALERT_WEBHOOK_URL` (https), `DISCORD_WEBHOOK_URL` (https),
`SMTP_HOST`, `SMTP_PORT` (587 STARTTLS / 465 implicit TLS), `SMTP_USER`,
`SMTP_PASS`, `SMTP_FROM`, `SMTP_TO`.
Queued alerts flush after requests; an entry is marked sent only when every
enabled+configured channel succeeds — no fake "sent". `POST /admin/alerts/test`,
`GET /admin/delivery` (toggles + configured yes/no, never the values).

## Prometheus
`GET /metrics` — requires admin token or `Authorization: Bearer $METRICS_TOKEN`.
Accounts by plan/access, devices, servers, peers, groups, usage bytes, MRR
estimate, security alerts/events/lockouts, outbox pending, over-data-limit users.

## Groups & invites
Groups (`/admin/group`, `/admin/groups`) can grant a plan + data limit to all
members; assigning a user to a group approves them. Invites (`/admin/invite`)
return a code **once** (only its hash is stored); redeem via
`POST /account/invite/redeem` grants plan/days/group. Max uses, expiry, revoke.

## Data limits
Plan defaults: free 10 GB, basic 500 GB, pro unlimited. Per-user override
(admin `set-data-limit` GB, negative = unlimited) and group limit win over plan.
Reported usage (`/admin/usage`) accumulates; crossing the limit removes the
user's WireGuard peers, kills tokens, and fires a `data-limit` security alert.
Admin `reset-usage` restores access. Honest: only reported usage counts.

## OIDC admin (optional)
Env: `OIDC_ISSUER`, `OIDC_CLIENT_ID`, `ADMIN_OIDC_EMAILS` (operator),
`ADMIN_OIDC_SUPER_EMAILS` (super). Send `Authorization: Bearer <id_token>`;
RS256 verified against provider JWKS, iss/aud/exp + verified-email allowlist.
Token auth (super/operator/viewer + TOTP) keeps working alongside.

## Backup / restore
`GET /admin/backup` and `POST /admin/backup/restore` — **super admin only**.
Checksum-protected JSON (account hashes, never numbers; no env secrets).
Tampered/corrupt backups are rejected. Restore replaces all data and is logged.
