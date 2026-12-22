# Wicked VPN Privacy Policy

**Status: beta draft, last updated 2026-12-22. This draft must be reviewed by
a qualified lawyer in the operator's jurisdiction before paid launch. It is
not legal advice and creates no attorney-client relationship.**

## The short version
Wicked VPN is built so there is as little data as possible to lose, sell, or
hand over. Accounts are random numbers. There is no field for your name,
email, phone number, or address — if you send one to the account API it is
rejected and not stored.

## What we never collect
- Traffic content, browsing history, destination IPs/domains, DNS queries
- Source IP addresses (raw), connection timestamps, session timelines,
  "last seen" times
- Name, email, phone, postal address, date of birth, social login
- Advertising IDs, third-party analytics, marketing pixels, session replay

## What we store, and why
See the live data inventory at `GET /transparency` and
`docs/legal/TRANSPARENCY.md`: account-number hash (never the number),
plan/expiry/status, hashed device ids (device limit), WireGuard public key +
tunnel IP for active peers (routing), aggregate bandwidth counters plus a
per-account total (data caps; no usage timeline), payment event ids
(idempotency/accounting), scrubbed support tickets, and a short-retention
admin/security log using salted hash prefixes instead of IPs.

## Payments
Card/PayPal identity is held by the payment processor under its own policy;
we never see or store card numbers. Planned anonymous options: cash by mail,
Monero, vouchers. Payment identity is never joined to VPN activity (there is
no activity record to join it to). Tax/accounting law may require keeping
payment records for a period set by counsel.

## Legal requests
See `docs/legal/LAW_ENFORCEMENT.md`. We cannot produce data we do not have.
Requests are counted in the transparency report.

## Your choices
Delete your account (admin delete / future self-serve) and the account hash,
devices, peers, and grants are removed. Losing your account number means
losing the account — there is no email reset, by design.

## Changes
Material changes will be posted here with a new date before they take effect
for paid service. Beta storage may reset; that will be announced, not hidden.
