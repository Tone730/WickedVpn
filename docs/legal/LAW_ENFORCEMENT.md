# Law-Enforcement & Legal Request Policy

**Beta draft — lawyer review required before paid launch. Not legal advice.**

## Principle
We do not collect user activity data, so we cannot produce it — for anyone,
including ourselves. This policy describes process; the protection is the
architecture (see TRANSPARENCY.md).

## What a request can and cannot return
Can return, if lawfully compelled and the account is identified to us:
account existence (by hash), plan/expiry/status, hashed device count, active
WireGuard public keys/tunnel IPs, payment event ids.
Cannot return (does not exist): traffic, destinations, DNS queries, source
IPs, connection times, session history, name/email/phone/address.

## Process
1. Requests must be in writing, identify the legal basis and jurisdiction,
   and be narrowly scoped. Overbroad requests are challenged with counsel.
2. We verify authenticity through independent channels before responding.
3. We disclose only data that exists and is legally required — nothing more.
4. We notify the affected user unless legally prohibited from doing so.
5. Every request is counted (kind/outcome/day only) in the transparency
   report. Target identifiers are not stored.
6. We do not voluntarily log, monitor, or retain data in anticipation of
   future requests, and we do not install backdoors. If compelled to change
   the service in a way that contradicts the privacy policy, we will say so
   to the extent the law allows (see warrant canary) and seek counsel on
   shutting down the affected service rather than silently complying.

## Emergency requests
Imminent-threat-of-death/serious-harm requests are reviewed with counsel on
an expedited basis. The same data limits apply: we cannot produce activity
data we never collected.

## Preservation / gag orders
Preservation demands and non-disclosure orders are reviewed by counsel for
validity, scope, and duration, and challenged where overbroad.
