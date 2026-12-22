# Pricing + account backend — design

Status: **DESIGN ONLY. There is no account backend, no payment processing,
and nothing to buy yet.** This doc defines what gets built before Wicked
charges anyone a cent, and the honest limits of the privacy claims that
come with it. Companion: `docs/PRIVACY_AND_ACCOUNT_MODEL.md` (account
model), `docs/RESIDENTIAL_NODE_OPERATOR.md` (operator payouts),
`docs/GO_LIVE.md` (what is real now).

## Principles

1. **Anonymous account numbers** (Mullvad-style): no name, email, phone, or
   social login to create or use an account.
2. **Payment identity stays with the payment processor**, separated from
   VPN entitlement and never joined to session data.
3. **No-logs means no activity logs**, stated precisely — not "we store
   nothing" (an account with paid time left is stored state, and pretending
   otherwise is a lie users eventually catch).
4. **One honest price.** No fake discounts, no countdown timers, no
   "was $12.99" anchoring, no auto-renew traps.

## Anonymous account numbers

- Account ID: cryptographically random, generated server-side (or
  client-side with server uniqueness check), high entropy (e.g. 16 digits
  grouped in fours for readability, backed by ≥64 bits of entropy — the
  display format must not shrink the entropy; if 16 digits is not enough
  against online guessing with rate limits, use more digits or a
  word+number format). Not derived from any personal attribute.
- The account number alone is **not** a credential. Sign-in = account
  number + separate secret (password/passkey-style credential or recovery
  code). Server stores only a verifier (slow hash) or public key, never
  the secret.
- Rate-limit + lockout on account-number guessing, with coarse,
  short-lived counters that don't become a source-IP history.
- Recovery: user-held recovery code shown once at creation. No email/phone
  recovery backdoor — if the user loses number + secret + recovery code,
  the account (and remaining time) is gone, and the signup screen says so
  in plain words before they pay.
- Devices: random revocable device credentials per install, capped per
  plan (cap published, e.g. 5 simultaneous connections — a number Wicked
  actually enforces, not marketing). No hardware fingerprinting.
- Account data stored, complete list: account ID, credential verifier,
  entitlement expiry, device credential verifiers, security state
  (revocations), consent/version records where applicable. Anything not on
  this list needs a privacy review before it is stored.

## Pricing model (structure, not yet prices)

No prices are set in this doc because there is no costed infrastructure to
price against yet. Structure to implement:

- **Flat time-based plans**: 1 month / 6 months / 12 months of full access.
  Longer plans cheaper per month; the per-month math shown plainly.
- **Same features on every plan.** No "basic" tier with the kill switch or
  privacy features paywalled. Residential exits, if they launch, may be a
  separate add-on because they have real per-GB operator costs — labeled
  as such, with the per-GB economics visible.
- **No auto-renew by default.** Prepaid time that simply expires; optional
  auto-renew only as an explicit opt-in with a reminder before charge.
  Expired = VPN stops working, account number and settings remain for
  top-up.
- **Free tier, if any, is honest**: clearly labeled limits (locations,
  speed, data), never "free" that secretly requires a card, and never
  funded by selling data or by silently turning free users into
  residential exit nodes (see operator consent rules — that combination
  is banned outright).
- **Refunds**: published window (e.g. 14–30 days, decided before launch),
  no dark-pattern retention flow, refund path works with just the account
  number + payment reference.
- **Price changes**: existing paid time honored at the old price; notice
  before renewal pricing changes.

Before setting numbers: cost one VPS location properly (bandwidth overage,
DDoS protection, support time, payment fees, taxes), then price so the
service survives without overselling capacity. A VPN priced below its
bandwidth cost either dies or starts logging/selling something.

## Payment privacy

- **Card payments**: processor (e.g. Stripe) sees the cardholder identity;
  Wicked receives a payment reference + entitlement result only. Say this
  plainly at checkout: "Paying by card means the payment processor knows
  who paid. It does not receive your VPN activity, and we do not join
  payment identity to sessions."
- **Privacy-preserving options** where legally/operationally supported:
  cash by mail with account number (Mullvad-style), and/or cryptocurrency
  via a processor — each with honest caveats (cash can be lost in transit;
  crypto transactions are public on-chain and only as private as the
  user's wallet hygiene). Never claim a payment method makes someone
  "untraceable."
- **Separation**: payment references live in a separate store/role from
  account entitlement and from VPN infrastructure. The VPN servers never
  see payment data; the billing system never sees session data. Joining
  them requires a deliberate, logged, break-glass process (e.g. chargeback
  fraud) defined before launch.
- **Retention**: minimum transaction reference needed for refunds,
  accounting, and tax law, with a written retention period set with
  counsel/accountant. Card numbers never touch Wicked servers (processor
  hosted fields/redirect only) — this also keeps PCI scope minimal.
- **No billing profile required** to create an account or use prepaid
  time. Invoices, if offered, use only what the user chooses to put on
  them.

## No-logs backend rules

What "no-logs" will mean, in the exact form it may be claimed publicly
(and only after implementation + independent review):

> Wicked does not log your browsing activity, DNS queries, destination
> addresses, connection timestamps per user, or source IP history. We
> store your anonymous account number, its credential verifier, and how
> much paid time remains. Payment processors hold their own records under
> their policies.

Engineering rules behind that claim:

- VPN servers: session state in memory only, discarded at disconnect; no
  per-user connection logs written to disk; aggregate capacity metrics
  only (total bytes/users per server, not per account).
- Auth service: verifies entitlement without recording "account X
  connected from IP Y at time T" as a retained record. Short-lived
  rate-limit counters are coarse and expire.
- Residential mode exception, disclosed: minimal session-assignment
  windows for abuse handling, short published retention
  (`docs/RESIDENTIAL_NODE_OPERATOR.md`). If that exception exists, the
  public claim must name it.
- Web/API access logs: minimized, short retention, no account numbers or
  tokens in logs, automated tests that fail if secrets/PII enter logs.
- Subprocessors (hosting, payment, email-if-any) listed publicly with
  what each can technically see. Wicked never claims a provider "cannot
  see" metadata it necessarily processes.
- Deletion: account deletion removes entitlement + credential records;
  backup expiry schedule documented so "deleted" has a real date.
- Independent privacy/security audit before strong no-logs marketing;
  publish the report or a faithful summary, including findings not yet
  fixed.

## Backend components to build (in order)

1. Account service: create account, credential verify, recovery, device
   enrollment/revocation, entitlement check for VPN servers.
2. Entitlement/billing service: payment processor webhooks → add time to
   account; refund handling; separate data store from (1)'s session path.
3. Directory service: signed server catalog (`docs/DIRECTORY_SIGNING.md`).
4. Abuse/ops tooling: credential revocation, aggregate dashboards,
   break-glass join process with audit trail.
5. Operator payout ledger (only with residential launch): separate from
   user billing; payout identity never joined to VPN accounts.

## Launch gates before charging money

- [ ] Legal: terms, privacy policy, refund policy, tax/VAT handling,
      jurisdiction review.
- [ ] Payment processor account in good standing; chargeback process.
- [ ] Logging audit of every component above; retention jobs tested.
- [ ] Account-number guessing / credential-stuffing defenses load-tested.
- [ ] Support process that never asks for secrets or full account numbers.
- [ ] Prices costed against real infrastructure; capacity limits enforced
      so sales cannot oversubscribe servers into uselessness.

Until then: **free prototype, SAMPLE labels where applicable, no checkout,
no price claims.**
