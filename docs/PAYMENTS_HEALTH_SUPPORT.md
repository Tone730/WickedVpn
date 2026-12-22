# v0.3.4 — payments, health/load balancing, support

## Payments (OFF until configured — no fake charges)
- Stripe: set `STRIPE_WEBHOOK_SECRET` on backend; webhook URL `POST /webhooks/stripe`.
  Checkout must set `client_reference_id` = user's admin id (hash prefix, shown in
  admin panel) and `metadata.plan` = `basic|pro`, `metadata.days` = 30. Never put
  the account number in Stripe metadata.
- PayPal: set `PAYPAL_WEBHOOK_ID`, `PAYPAL_CLIENT_ID`, `PAYPAL_CLIENT_SECRET`;
  webhook URL `POST /webhooks/paypal`; `custom_id` = `userId:plan:days`.
- Verified events auto-grant/extend plan; refund/cancel revokes + removes peers.
  Duplicate events never double-grant. Unmatched payments alert admin, grant nothing.
- Still needed before charging: checkout links in `site/config.js`, real servers,
  lawyer review of legal drafts (docs/LAUNCH_CHECKLIST.md).

## Server health / load balancing
- Each server (or cron) POSTs `/admin/server-health` (admin token) every minute:
  `{serverId, loadPct, cpuPct, memPct, peers, latencyMs, up}`.
- No report for 5 min = stale; down/stale/disabled excluded from picks.
- `GET /directory/best?country=&city=&kind=` returns least-loaded healthy server.
  Client Settings → Auto-pick does the same. Sample locations are never picked.

## Support tickets
- User: Settings → Auto-pick & support (account number login, max 5 open).
- Admin: panel "Support tickets" — reply / close / reopen; `GET /admin/tickets`,
  `POST /admin/ticket`. Payments + health sections sit below tickets.
