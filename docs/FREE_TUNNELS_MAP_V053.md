# v0.5.3 — many free tunnels, real map, dead-button audit

John installed v0.5.1: UI rendered, Connect was dead (fixed v0.5.2), and the
map was a dot on blank. This round:

## Free tunnels (52, all clickable from Connect)
Connect → free-tunnel chooser now lists 52 ranked paths, each with what is
free, honest limits, steps, official link, and a working action:
- Import & connect via bundled engines: Proton/Windscribe/hide.me/Privado
  WireGuard, Calyx/Riseup/VPN Gate (manual, logs warning) OpenVPN, any
  WireGuard .conf / OpenVPN .ovpn, AmneziaWG self-hosted. Script hooks refused;
  Connected only after a real handshake.
- One click: bundled Tor start/stop; official WARP connect/disconnect.
- Detect official app: Psiphon, Lantern.
- Validate key (engine auto-start not wired — labeled, never fake-connected):
  Outline/Shadowsocks ss://, Xray vless://, Hysteria2/TUIC.
- Guide + official page: SoftEther, TunnelBear, I2P, Nym, Lokinet,
  Tailscale, Headscale, NetBird, Oracle Always Free own server, home server.
Rules held: own-use only, never sellable, never fake Wicked locations, no
scraping (VPN Gate is manual download only), no free-tier abuse.

## Real map
Embedded simplified continent polygons (`src/lib/worldmap.ts`, authored for
this repo) — offline, no tiles, no tile-server IP leak, works under file://.
Land, before/after pins, arc, sample (hollow) vs real (filled) location pins,
continent labels EN/ES, zoom in/out/whole-world. Both the IP map and the
locations map use it. Regression test asserts landmass paths exist.

## Dead-button audit
Every `<button>` in `src/app` now has an onClick (test-enforced), and
`disabled` is only allowed while busy/transitioning. Fixed: sidebar Help
button (did nothing), plan buttons (disabled → honest explanation),
quick-connect Pick (disabled with no server → explains + points to free
tunnels), Tor bridges start (disabled → explains), OpenVPN/AmneziaWG connect
(disabled until valid → explains). Automation toggles stay OFF by default.

## Still not code (unchanged, honest)
EXE install + real handshake + IP-pin move on John's PC; first real Wicked
server; backend deployed; kill-switch proof + Mullvad benchmark (keep paying
$5/mo until both pass); Stripe/PayPal, lawyer, signing, audit, native mobile.

## Expansion (John, same day): more locations, more connections, own locations
Sources checked 2026-12-22 (official pages): Proton free (10 countries,
unlimited, auto-assigned), Windscribe free (10 countries, 10 GB w/ email),
hide.me free (8 locations/7 named, unlimited, 1 connection), Privado free
(10 GB/30 days, 12 locations official blog, 1 connection, WG/OpenVPN/IKEv2),
Planet VPN free (6 locations/5 countries, no cap, ads), TunnelBear free
(2 GB/mo, country choice now paid), AdGuard free (3 GB/mo, 10 locations
advertised), Hotspot Shield Basic (US only, ads, daily limit), Amnezia Free
(no registration, split/not full-device, no location choice), NetBird free
(5 users/100 machines, exit nodes incl. free), Outline (free open-source
software, own server + access keys, hosting not automatically free),
Tailscale personal (non-commercial, own exit nodes), ZeroTier free
(reported 10 devices/1 network — check official). Zoog/Browsec/Avira/Opera/
Calyx/Riseup labeled check-official where not itemised.

Locations: 58 provider pins on the offline landmass map, filterable by
provider, each labeled provider + limits + action via Connect chooser.
Never Wicked-owned, no fake ping/load. AdGuard/TunnelBear/Calyx/VPN Gate/
Tor/WARP listed without pins (automatic/varies — not invented).

Architecture (engines ≠ providers):
```
Connection manager (ranking/latency/failover — OFF by default)
 ├─ Owned tunnels: WireGuard, home, Oracle VPS, future Wicked
 ├─ Provider tunnels: Proton, Windscribe, hide.me, Privado, WARP, Planet…
 ├─ Alternative transports: OpenVPN, SoftEther, AmneziaWG, MASQUE, IKEv2/SSTP
 └─ Experimental: VPN Gate, Tor, Shadowsocks, Xray, I2P/Nym/Lokinet…
        ↓
Windows tunnel/routing engine (DNS, IPv4/IPv6, WFP kill switch, leak checks)
```
Warning shown in UI: providers don't grant redistribution; official
clients/user-authorized configs only; no scraping credentials; no silently
reusing provider servers for customers. Public relay directory optional/
experimental, never default.

Build our own locations (Settings): Oracle Always Free (card for verify,
$0 in tier, idle reclaim, risky to sell on), Google Cloud free (tiny egress,
trial traps), home WireGuard (only no-card, CGNAT limits), AWS (card/bank —
John hit it, never no-card), paid VPS when selling. Region picker labeled
"not live yet", provisioning scripts with copy buttons, Admin add steps,
mesh detection commands (tailscale/netbird/zerotier status).

Gaming panel (Settings): real probe latency/jitter only, WireGuard
preferred, nearest location, no fake FPS/ping claims.

Priority order (John): 1 WireGuard primary, 2 WARP, 3 Tailscale exit nodes,
4 NetBird private/routes, 5 AmneziaWG, 6 Privado Free, 7 ZeroTier gateways,
8 Outline Shadowsocks, 9 TunnelBear, 10 Amnezia Free selective. Shown at the
top of the Connect chooser; automation/failover OFF by default.

More free (verified 2026-12-22): URnetwork free 30 GiB/day, 2 devices, no
card/ads, community exits, official app (high priority provider);
Psiphon (free/no account fallback), Lantern (regional daily limits),
RiseupVPN (donation/no account/open source); VPNBook public US/CA/UK/DE/FR/PL
OpenVPN/WireGuard — LOGS IP+times, shared creds rotate (never copied into
Wicked), not default privacy; PeerShield P2P community exits claimed
unlimited — EXPERIMENTAL/AUDIT-NEEDED, bandwidth-sharing warning.
Provider adapter system: official client where permitted, user-authorized
config imports, OpenVPN/WireGuard profiles, external tunnel health via IP
map, latency/packet-loss measured in Gaming panel, safe disconnect +
kill-switch enforcement (experimental opt-in, proof-gated). No copied
credentials, no bundling provider servers as own. No gaming-fast claims
until benchmarked latency/jitter/throughput/packet loss.

## VpnHood — original engine, credited accurately
John corrected 2026-12-22: the other AI that prepared the original
semi-done WickedVpn repo started the VpnHood integration. Evidence in
main: service/Wicked.Core/Engine/VpnHoodEngine.cs (VpnHoodClient +
WinTun adapter), DpapiAccessKeyProvider.cs (DPAPI access-key vault),
Wicked.Core.csproj pinned VpnHood.Core.Client +
VpnHood.Net.VpnAdapters.WinTun 9.1.905, README "first VpnHood/WinTun
adapter exist... engine deliberately rejects connections until traffic
enforcement is implemented". So VpnHood was the FIRST engine; WireGuard
became primary in later rounds. This round finishes the usable surface:
VpnHood entry in the Connect chooser (access-key format validation, key
never shown/stored by UI), server/vpnhood/ install guide + dry-run
script for one Linux VPS, and the ONE-real-server checklist in Settings.
Engine still fails closed until Windows kill-switch lockdown is proven
on John's PC. LGPL-2.1: notices, library source, relink/replace
assemblies, share modifications to VpnHood itself; lawyer review
before selling. Never ship sample/shared access keys.
