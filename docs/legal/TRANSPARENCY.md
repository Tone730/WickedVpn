# Wicked VPN Transparency Report (template + live endpoint)

**Beta draft — lawyer review before paid launch. Not yet independently
audited. Do not market "audited no-logs" until an external audit exists.**

Live machine-readable version: `GET /transparency` on the backend
(data inventory, retention table, legal-request count, audit status).
Warrant canary: `GET /warrant-canary` (operator must publish + refresh it;
absent/stale = no assurance).

## Model (Mullvad-style, researched 2026-12-22)
Mullvad's protection is architectural, not rhetorical: numbered accounts with
no email/name/password, no logging of traffic/DNS/IPs/connection
times/bandwidth, RAM-only (diskless) servers, cash/Monero payment options,
published third-party audits, and a public account of the April 2023 Swedish
police search that left with no customer data. Notably Mullvad publishes no
warrant canary and no transparency report — its position is that there is
nothing to report. Wicked adopts the architecture and additionally publishes
this report + canary as a signal, while being explicit that neither document
is legal protection by itself.

## Data inventory
Authoritative copy is `DATA_INVENTORY` in `server/backend/core.mjs`, served
by `/transparency` so the published table cannot silently drift from code
without a code change. Rows marked "never" have no storage field.

## Retention (enforced by `pruneStore`, tested)
| Data | Retention |
|---|---|
| Security events (hashed IP prefixes) | 30 days |
| Acknowledged security alerts | 30 days |
| Admin audit log (hash-prefix ids) | 90 days |
| Sent notification outbox | 7 days |
| Closed support tickets (scrubbed) | 30 days after close |
| Payment event ids | ~7 years (accounting; counsel to confirm) |
| Account created date | day granularity only |
| Connection timestamps / last seen | never stored |
| Usage | aggregate counters only, no timeline |

## Legal requests
Count only, by coarse kind/outcome, day granularity. Target identifiers from
a request are never stored. See LAW_ENFORCEMENT.md.

## Audit roadmap
Threat model → reproducible builds → RAM-only server proof
(`server/ram-only/check.sh`) → independent privacy/security audit → publish
report + fixes. Funded by sales; until then claims stay labeled unaudited.
