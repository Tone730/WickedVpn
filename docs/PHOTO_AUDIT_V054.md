# v0.5.4 — photo audit: everything John sent, checked item by item

John (2026-12-22): "look threw all the new shit I send you and add as much
as u can" + "I know this shit still isn't done u need to keep working and
figuring out what's up". Audit of v0.5.3 against his photos; gaps fixed here.

## Present already in v0.5.3 (verified in code, not re-claimed)
- 52 free tunnels in Owned/Provider/Alternative/Experimental groups,
  priority 1–10, redistribution warning, adapter rules (official clients /
  user-authorized configs only, no scraped credentials, no resale).
- Providers: WARP, hide.me, Windscribe, Proton, Privado (10 GB/30d),
  Amnezia Free (split, no registration), TunnelBear (2 GB), URnetwork
  (30 GiB/day verified), Psiphon, Lantern, Riseup, VPNBook (LOGS IP+time
  warning, creds never copied), PeerShield (experimental/audit-needed,
  bandwidth-sharing warning), Calyx, Planet, AdGuard, Hotspot Shield,
  VPN Gate (manual only, logs warning), Tor (bundled, one click).
- Mesh/self-hosted: Tailscale exit nodes, NetBird, ZeroTier, Outline
  access keys, Headscale, Algo/PiVPN/wg-easy/Pritunl/Defguard/Firezone/
  Nebula/Yggdrasil/Netmaker guides.
- Own infrastructure: Oracle Always Free (card-for-verify, idle reclaim),
  Google (tiny egress/trial traps), home (only no-card, CGNAT), AWS
  (card/bank — never no-card), paid VPS; region picker "not live yet",
  provisioning copy buttons.
- VpnHood: original first engine from John's other AI, credited; access-key
  validation, server/vpnhood one-Linux-VPS guide, LGPL-2.1 notes, engine
  fails closed until kill-switch proof, WireGuard primary.
- Real offline landmass map, 64 provider pins (never Wicked-owned, no fake
  ping/load), before/after IP pins + arc, EN/ES, zoom.
- Connect never dead; every button onClick + disabled-only-while-busy,
  test-enforced. Automation/failover OFF by default.
- Gaming panel: measured latency/jitter only, no fake FPS claims.

## Gaps found + fixed in v0.5.4
1. **Official-app detection was Psiphon/Lantern only.** Now 14 apps:
   Psiphon, Lantern, Proton, Windscribe, TunnelBear, Privado, Amnezia,
   URnetwork, Outline, Tailscale, NetBird, ZeroTier, SoftEther, I2P —
   service checks fixed Program Files paths (never PATH), UI Detect button
   on every matching chooser entry, wording honest that portable/per-user
   installs aren't seen. No paths/user data leave the service.
2. **No tunnel health verdict in the chooser.** New health check: save IP
   before connecting → connect → check again. Verdict protected only when
   the exit IP actually moved; same IP = not-protected; stale handshake
   (>180s) or DNS outside = degraded; missing lookup = unknown. Lookup
   only on button press (service sees the IP checked); before-IP kept only
   in the panel. EN/ES.
3. **Gaming stats math** (`probeStats`): loss/jitter/avg from measured
   probes only, grade unknown under 3 probes — no gaming-fast claim
   without benchmark numbers.
4. Release ledger corrected (v0.5.3 = 52 tunnels/64 pins, was stale "28").

## Still honest limits (not code, unchanged)
- Install/handshake/IP-pin move on John's PC unproven for v0.5.3/v0.5.4 —
  keep Mullvad $5/mo until ours passes benchmark + kill-switch proof there.
- ss:// / vless:// / hysteria2:// / VpnHood keys validate only; engine
  auto-start not wired (labeled in UI, never fake-connected).
- First real Wicked server, deployed backend, Stripe/PayPal + test
  purchase, lawyer review, code signing, independent audit, native mobile.
- Third-party free = own-use only, never sellable Wicked locations.
