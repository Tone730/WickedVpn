# Residential node operator mode — design + scaffold

Status: **DESIGN + SCAFFOLD ONLY. No node network exists, nobody is earning
anything, and no residential exit in the app is real yet.** App entries stay
labeled SAMPLE until a real, consented node is online and tested. See
`server/residential-node/README.md` for the two legitimate routes (own node
network, or wholesale contract) and the licensing warning about Mysterium.

A residential exit means a real person's home internet connection carries
someone else's traffic, and websites see that home IP address. That is the
whole feature and the whole risk. This doc defines how Wicked would run it
without screwing over operators or users.

## Non-negotiables

1. **Opt-in only, OFF by default.** Operator mode ships disabled. Installing
   Wicked VPN never turns a machine into an exit node. No pre-checked box,
   no "earn while you sleep" dark pattern, no enabling it as a side effect
   of any other toggle, update, or free-tier condition.
2. **Explicit, informed, revocable consent** (flow below) before any traffic
   flows, and a one-click stop that actually stops it.
3. **The operator's own connection comes first.** Hard caps on bandwidth,
   data, hours, and concurrent sessions; traffic pauses automatically when
   caps hit or the operator is actively using the link.
4. **No exit traffic categories that predictably burn a home IP** (below).
5. **Honest earnings.** Pay is per delivered GB at a published rate. No
   token, no points-with-no-value, no "up to $X/month" marketing math.
6. **Abuse handling is Wicked's job, not the operator's.** Operators get a
   working abuse-desk path and a plain-language explanation of what to do
   if their ISP or a rights holder contacts them.

## Consent flow (operator)

Operator mode is enabled only through this sequence, in order. Skipping a
step in code is a bug, not a shortcut.

1. **Plain-language disclosure screen**, before any form fields:
   - "Your home IP address will be shown to websites other Wicked users
     visit. Some sites may block or flag your IP. Your ISP may contact you
     about traffic you did not personally generate."
   - What categories are allowed/blocked (below), what caps exist, how pay
     works, how to stop, and that stopping is instant and penalty-free.
   - Legal basics: operator must be the account holder or have the account
     holder's permission; must check their ISP terms allow sharing/resale;
     must be 18+ (or local age of majority); tax reporting may apply to
     earnings.
2. **Separate, unchecked checkboxes** (none pre-ticked):
   - I understand my home IP will be visible as an exit address.
   - I have permission from the internet account holder and my ISP terms
     allow this.
   - I understand Wicked cannot guarantee earnings, IP reputation, or that
     my ISP will not object.
3. **Caps setup with safe defaults** (below). Operator must see and confirm
   the caps; "unlimited" is not offered as a default and requires typing
   the value deliberately.
4. **Identity/payout verification** only at payout time, kept in the payout
   system, never joined to VPN session data (see
   `docs/PRICING_AND_ACCOUNT_BACKEND.md`). Running a node must not require
   linking the operator's payout identity to their VPN account number.
5. **Written record**: timestamped consent version + caps snapshot stored
   server-side; operator can view/download it. Any material change to
   terms, categories, or rates requires fresh consent before it applies.
6. **Cooling-off / kill switch**: prominent Stop button in the app and on
   the account page; stopping deregisters the node immediately, drains
   sessions, and does not forfeit already-earned balance.

## Caps — OFF by default, conservative when on

Defaults live in `server/residential-node/config.example.json` and are
enforced by `server/residential-node/validate-config.mjs`. Until an
operator completes consent, `operatorMode.enabled` is `false` and the node
agent must refuse to register or forward traffic.

| Control | Default when enabled | Notes |
| --- | --- | --- |
| Operator mode | **OFF** | Explicit opt-in only |
| Max upload share | 10 Mbps | Operator can lower; raising above 50 Mbps requires re-confirming disclosure |
| Max download share | 10 Mbps | Exit traffic is mostly symmetric; cap both ways |
| Monthly data cap | 100 GB | Hard stop at cap, not a warning |
| Daily data cap | 10 GB | Prevents one bad day burning the month |
| Active hours | Operator-chosen window | Outside window = node offline |
| Concurrent sessions | 5 | Per-node, enforced by agent + backend |
| Pause when operator active | On | Local traffic priority; node yields |
| Pause on metered connection | On | Never burn a capped/metered link |
| Auto-restart after reboot | Off | Operator turns it back on deliberately |

Caps are enforced in two places: the node agent (local, works even if the
backend is unreachable) and the backend scheduler (won't assign sessions
past caps). If the two disagree, the stricter limit wins.

## Exit traffic categories

Default posture: **allowlist, not blocklist.** A home IP is not a datacenter
IP; one spam run can get it blacklisted for the operator's own email,
banking, and streaming.

Allowed by default: general web browsing over standard ports (80/443),
DNS over the tunnel, common streaming/gaming ports the operator opts into.

Blocked by default, no operator override in v1:

- SMTP / mail submission ports (25, 465, 587) — spam cannon risk.
- Port scanning / brute-force patterns (rate + fan-out limits, below).
- Torrent peer traffic unless the operator explicitly opts in after a
  separate disclosure about copyright notices arriving at their address.
- Anything to Wicked's own abuse blocklist (known C2, credential-stuffing
  infrastructure), maintained server-side and pushed as signed config
  (see `docs/DIRECTORY_SIGNING.md`).

Category policy is enforced at the node agent egress firewall and at
session assignment. It is **not** content inspection: Wicked does not read
payloads, TLS-intercept, or log destinations per user (see
`docs/PRIVACY_AND_ACCOUNT_MODEL.md`). Port/category rules + rate limits
only.

## Abuse controls

- **Per-session rate limits**: new-connection rate, concurrent connections,
  and destination fan-out caps per session, so one user cannot scan or
  flood through a home link.
- **Per-user accountability without logging**: sessions are authorized by
  the backend with short-lived credentials. If an abuse report arrives
  (timestamp + exit IP + destination), Wicked can identify which account
  credential held that session window from minimal, short-retention
  session-assignment records — and must define that retention honestly in
  the privacy policy before launch. This is the one place residential
  mode forces a logging tradeoff; do not pretend otherwise. No destination
  history, no payloads, no browsing logs — assignment window only, deleted
  on the published schedule.
- **Abuse desk**: published contact, ticket SLA, template responses for
  ISPs/rights holders explaining the node program, and a process to
  suspend a user credential or a node fast. Operators forward any notice
  they receive to Wicked and do not have to fight it alone.
- **Node health/reputation checks**: periodic checks whether the exit IP
  lands on major blocklists; auto-pause + notify operator if it does.
- **Operator protection**: Wicked, not the operator, is the point of
  contact in WHOIS/abuse listings where the program controls that; where
  it can't (home IP WHOIS is the ISP), the consent disclosure says so
  plainly.
- **No resale of operator data.** Operator IP, location beyond coarse
  region needed for routing, and earnings data are never sold or used for
  ads.

## Earnings model (honest)

- **Rate**: published USD per GB of *delivered, billable* exit traffic
  (bytes actually forwarded for paying users), shown in the app before
  consent and in every payout statement. Rate changes apply prospectively
  only, with notice + fresh consent to continue.
- **Math shown to operators, with real numbers**: e.g. at an illustrative
  $0.10/GB, a node delivering 100 GB in a month earns $10. That is the
  scale of this: pocket money for most home nodes, not rent. Marketing
  must use the median actual payout once data exists, never the top node.
  The $0.10 figure here is an example for the disclosure template, **not**
  a promised rate — the real rate is set only when there are paying users
  and a wholesale comparison price.
- **No earnings before revenue**: until users pay for residential exits,
  operator payouts are $0 and the program is labeled beta/unpaid. Do not
  recruit operators with earnings claims before the money exists.
- **Payouts**: monthly, minimum threshold disclosed up front, via the
  payout provider; unclaimed/forfeited balance rules stated in the terms.
  Tax forms/reporting handled by the payout provider where required;
  operators are told this before first payout, not after.
- **Fraud controls**: pay only for traffic from distinct paying accounts,
  cap self-traffic (operator using their own node earns nothing), anomaly
  checks for traffic farming. Withheld earnings require a stated reason
  and an appeal path.
- **Costs operators bear**: electricity, bandwidth/data-cap usage, possible
  ISP plan consequences. Disclosure estimates these plainly instead of
  quoting gross pay as profit.

## Architecture sketch (scaffold, not built)

- Node agent (operator machine / Pi / mini-PC): WireGuard endpoint, NAT
  traversal (STUN + UDP hole-punch, relay fallback for CGNAT), local caps
  + egress category firewall, signed-config client, kill switch.
- Backend: node registry (coarse region, capacity, caps, consent version),
  session assignment, per-GB accounting from agent-signed counters
  (cross-checked against user-side counters), abuse desk tooling, payout
  ledger kept separate from VPN account data.
- Client: residential locations appear in the directory only when real
  nodes are online; directory entries are signed
  (`docs/DIRECTORY_SIGNING.md`) and labeled with node count honestly —
  a region with 2 nodes is not "global residential coverage."

## Launch gates (all required before first real operator)

- [ ] Legal review: ISP-terms guidance, operator agreement, tax/payout,
      copyright-notice handling, jurisdiction limits.
- [ ] Abuse desk staffed with published contact + response templates.
- [ ] Session-assignment retention defined, implemented, and disclosed.
- [ ] Consent flow implemented exactly as above; defaults verified OFF in
      a fresh install test.
- [ ] Caps + category firewall proven under load on a real home link.
- [ ] Earnings rate funded by actual user revenue; disclosure uses real
      numbers.
- [ ] Independent privacy/security review of node + backend.

Until every box is checked: **SAMPLE labels stay, operator mode stays a
design doc, and nobody is promised a cent.**
