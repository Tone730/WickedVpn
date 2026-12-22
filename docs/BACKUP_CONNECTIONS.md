# Backup connections (v0.3.8)

John asked for backup alternatives with better connections. This round adds a
ranked fallback chain so one dead tunnel never leaves him exposed or offline.

## Fallback chain
- Order: Wicked own/home server → Proton Free config → hide.me Free config →
  Windscribe Free config → RiseupVPN official app (last resort).
- **Auto-switch is OFF by default.** When ON: switches only if current quality
  score < 40, a healthy backup exists, cooldown (120s) passed, and fewer than
  6 switches/hour (anti-flap). No healthy backup = stay put and say so —
  never fake-connected.
- Failed candidates cool down with exponential backoff (60s → 15min cap).

## Connection quality score (0–100)
Weighted from real measurements only: latency 30, loss 20, jitter 15,
handshake age 15, throughput 10, server load 10. No measurements = grade
"unknown", score 0 — never faked. Stale handshake (>180s) zeroes that part.

## More backup routes researched
RiseupVPN + Calyx (free, no account, official app only), hide.me Free
(WireGuard config import), PrivadoVPN Free (official app — config generator
is Premium-only), TunnelBear Free (data-capped app), wg-easy / PiVPN / Algo /
Pritunl / Defguard (self-host on servers John controls), ZeroTier / EasyTier
(mesh backup, exit = own IP), frp/Rathole relay to beat CGNAT.
Third-party free routes are **own use only, never sellable**. Self-host stacks
are sellable only on John's servers where provider terms allow resale.
wg-easy is AGPL: run it, don't copy its code into Wicked.

## Multi-WAN
Ranks underlay links (ethernet > fast Wi-Fi > metered hotspot last; down
links score 0) so the tunnel rides the best internet connection available.

## DNS-over-HTTPS fallback
Quad9 / Cloudflare / Mullvad / AdGuard DoH in fallback order if tunnel DNS
fails. Honest note in-app: the DoH provider sees DNS queries; tunnel DNS
stays first choice.

## Unproven
Windows install/render of v0.3.8 and a real failover on John's PC (needs a
primary tunnel + one imported backup config, then kill the primary).
