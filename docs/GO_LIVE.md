# Go-live: what is real now vs what still gates selling

Updated v0.8.7 (2026-12-26). CONNECT proven on John's PC v0.8.3 after the IONOS UDP 51820 rule; server backend updated to v0.8.6 live 2026-12-26. v0.8.7 adds Advanced connection options (all OFF default): TCP 443 mode via wstunnel for UDP-blocked networks (needs the v0.8.7 server update — update-server.sh installs pinned wstunnel + Caddy /wg-tcp route; not live until run + PC-tested), ad-block DNS, LAN access, compatibility MTU 1280. Normal UDP CONNECT remains the proven default. The first real Wicked server IS live:
IONOS VPS, WireGuard UDP 51820, backend + Caddy HTTPS, peer-sync every
10s. CONNECT auto-provisions an anonymous account and tunnels to it —
no config file, account number, or commands for the user.

## Still unproven / gating
1. Install + CONNECT proof on John's PC: handshake, IP pin moves,
   browsing/speeds, clean DISCONNECT, Mullvad benchmark. Keep Mullvad
   until this passes. (v0.8.0 fixed the config-deletion root cause;
   v0.8.3 batch-fixed the pre-install audit findings. v0.8.3 on John's
   PC: adapter created, handshake timeout UDP 51820 — root cause is the
   IONOS hardware firewall, which by default allows only TCP
   22/80/443/8443/8447 inbound; UDP 51820 was never opened in the panel,
   so handshakes die before reaching the VM while HTTPS provisioning
   works. Fix: IONOS panel -> Servers & Cloud -> Network -> Firewall
   Policies -> add inbound UDP 51820 rule. No server command can open
   the cloud firewall from inside the VM.)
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
