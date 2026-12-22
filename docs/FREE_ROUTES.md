# Free routes to a real tunnel (v0.3.7)

Free VPNs exist — each with a catch. Wicked uses only legal routes:
no scraping server lists, no abusing free tiers, no reselling someone
else's free service, no fake locations.

## What actually works free today
1. **Proton VPN Free config import** — free account, official WireGuard
   config download (Downloads → WireGuard configuration), import in
   Settings → Free routes, connect via own-tunnel import. Real locations,
   1 device, your account only. Closest free Mullvad replacement.
2. **Home server** — your residential IP, no card/account. Needs public
   IP + UDP port-forward; CGNAT breaks it.
3. **Oracle Always Free** — your own server/region; card for verify,
   idle reclaim risk. Beta/proof, not a resale foundation.
4. **Windscribe Free config import** — data-capped; your account only.

## Manual / last resort
- **VPN Gate**: free volunteer relays, no account. You pick + download
  the .ovpn yourself (Wicked does not scrape). Connection logs kept
  3+ months, operators are strangers — no banking/sensitive logins.
  OpenVPN engine not bundled yet (validated import only).
- **Cloudflare WARP**: official app only. No location choice, not
  identity-hiding, and Cloudflare terms prohibit providing a VPN/proxy
  service on its network — never a Wicked location.

## Self-host building blocks (sellable only on your servers)
Outline (Shadowsocks), AmneziaVPN (obfuscated), Headscale, NetBird,
Nebula/Yggdrasil. Mesh/exit-node routes give your own IP location,
not public countries. Check host resale terms before selling.

## Not a VPN
Tor/I2P: anonymity networks, slow, exit country unpromised. Never
sell "Tor locations".

## Money path
Free = prove tunnel + own use. Sales need servers you control with
resale allowed; revenue funds VPS locations (OVH-style anti-DDoS),
then Wicked locations replace free imports.
