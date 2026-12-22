# Warrant Canary

**Beta draft — lawyer review required. A canary is a signal, not a shield.**

Live status: `GET /warrant-canary` on the backend. It reads
`CANARY_STATEMENT` + `CANARY_UPDATED` from the operator's environment.
Fresh = updated within 45 days. Absent or stale must be treated as **no
assurance** — the endpoint says so plainly instead of faking a canary.

## Operator procedure (monthly)
1. Confirm with counsel that the statement below is still true.
2. Date and sign it (PGP or equivalent) and publish the signed text.
3. Set `CANARY_STATEMENT` / `CANARY_UPDATED` on the backend.
4. If the statement can no longer be made, stop updating it and seek counsel
   immediately. Do not publish a false canary.

## Template statement
> As of [date], Wicked VPN has not received any secret court order, gag
> order, or demand to log user activity, and has not installed any backdoor
> or modified the service to collect data described as never collected in
> the privacy policy.

## Honest limits
Canary law is untested in many jurisdictions; a court might compel continued
publication. That is why the real protection is not collecting the data.
