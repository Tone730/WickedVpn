# Go-live: what is real now vs what still gates selling

Updated v0.8.2 (2026-12-24). The first real Wicked server IS live:
IONOS VPS, WireGuard UDP 51820, backend + Caddy HTTPS, peer-sync every
10s. CONNECT auto-provisions an anonymous account and tunnels to it —
no config file, account number, or commands for the user.

## Still unproven / gating
1. Install + CONNECT proof on John's PC: handshake, IP pin moves,
   browsing/speeds, clean DISCONNECT, Mullvad benchmark. Keep Mullvad
   until this passes. (v0.8.0 fixed the config-deletion root cause;
   v0.8.2 batch-fixed the pre-install audit findings.)
2. Kill switch proof on Windows — experimental opt-in, OFF by default.
3. Payments (Stripe/PayPal + test purchase), code signing, lawyer
   review, independent audit — before charging anyone.
4. More locations = more servers, funded by sales. Residential =
   consenting node operators or wholesale; no shortcut. WARP fallback
   uses an unofficial registration method that Cloudflare can block;
   it is never a sellable Wicked location.

## Honest limits
- No VPN makes you anonymous to your ISP; sites see the exit IP.
- DDoS: host scrubbing absorbs big attacks; nftables only brakes small
  floods. A saturated home link cannot be fixed by any VPN.
- Speed: WireGuard + nearby server ≈ minimal loss; distance, server
  load, multihop and obfuscation cost speed.
