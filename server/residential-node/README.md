# Residential exits (Mysterium model) — needs people, not just code
A residential IP is a real home internet connection. No client or VPS can
fake one honestly. Two legitimate routes:
1. **Own node network (long-term):** volunteers/operators run a Wicked node
   agent on a home connection (Raspberry Pi/mini-PC), consent in writing,
   get paid per GB, can cap bandwidth/hours, exit traffic categories are
   restricted, abuse desk + takedown process required. Node = WireGuard
   endpoint + NAT traversal (STUN/UDP hole-punch, relay fallback) +
   discovery/accounting backend. This is a business + legal build, not a
   toggle. GPL-3 Mysterium node code must NOT be copied into a closed/
   differently-licensed product; reimplement ideas only.
2. **Buy residential bandwidth wholesale** from a provider and resell —
   contract, per-GB cost, acceptable-use limits. Never scrape/abuse free
   residential proxies; that is other people's connections without consent.
Until one exists, the app labels residential entries SAMPLE.

## Operator mode design + scaffold (added, still not built)
Full design: `docs/RESIDENTIAL_NODE_OPERATOR.md` — consent flow, bandwidth/
data/hour caps **OFF by default**, exit-category allowlist, abuse controls,
and an honest per-GB earnings model (no earnings claims before real revenue).
Scaffold in this folder:
- `config.example.json` — operator config with safe defaults (mode OFF).
- `validate-config.mjs` — dependency-free validator; refuses to enable
  operator mode without completed consent, bounded caps, and v1 hard blocks
  (mail ports, scanning patterns). Run: `node validate-config.mjs`.
