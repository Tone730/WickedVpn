# Get a server — every way (plain language, v0.5.8)

John: a VPN app needs a server to connect TO. No server = no tunnel.
Here is every way to get one, fastest first. In-app: Settings →
"Get a server — every way" panel, same list with copy buttons.

## 1. Free config import — fastest, $0, no server of your own
Proton VPN Free / hide.me Free / Windscribe Free give you a WireGuard
config file. Wicked: Connect → Import free config → pick the file →
consent → handshake → IP moves to that country. Own use only — you
cannot sell access on their free servers.

## 2. Tor / WARP — no server at all
Connect → Start Tor now (bundled). Apps use SOCKS5 127.0.0.1:9050.
Or install official Cloudflare WARP and turn it on in Connect.
Tor is not full-device; WARP is nearest Cloudflare, no country choice.

## 3. Home PC WireGuard server — $0, no card, residential IP
Run as Administrator:
`powershell -ExecutionPolicy Bypass -File server\home-windows\Setup-WickedHomeServer.ps1`
It installs official WireGuard, makes keys, opens firewall UDP 51820,
starts the server, writes a peer config. You do one manual step:
router → forward UDP 51820 to your PC. If your router WAN IP differs
from your public IP you are behind CGNAT and this cannot work — use
Oracle/VPS. Speed ceiling = home upload. PC must stay on.

## 4. VpnHood server on home PC — original engine, $0, no card
Run as Administrator:
`powershell -ExecutionPolicy Bypass -File server\vpnhood\Setup-VpnHoodServer.ps1`
Official VpnHood server installer + firewall 443 + generates access
key (`vh:...`). Router: forward 443 TCP+UDP. Paste key in Wicked
Settings VpnHood panel → vault → consent → Connect → IP moves.

### What the original VpnHood code actually did vs missing
Had: engine adapter (VpnHoodClient + WinTun), DPAPI access-key vault,
pinned NuGet 9.1.905. Missing: connect gate was OFF (always rejected),
no way to put a key in, no server install, and no server/key existed
to connect to. Baked-in engine, nothing to connect to. Fixed v0.5.6
(provision + consent connect + Linux server) and v0.5.8 (Windows home
server one-click + this guide + proof below).

## 5. Oracle Cloud Always Free — $0 own cloud server
Card required to verify identity (not charged), idle instances can be
reclaimed, risky to sell on. Create Ubuntu instance → open UDP 51820
(and 443 for VpnHood) in Oracle security list → SSH →
`sudo bash server/deploy/provision-first-server.sh` → import config →
IP moves. Or VpnHood: `sudo bash server/vpnhood/install.sh --yes`.

## 6. Paid VPS — sellable route (~$5/mo class)
Ubuntu VPS → open UDP 51820/443 → provision script above → verify →
add/enable in Admin. Pick anti-DDoS host if selling.

## 7. Own-proxy pack — Shadowsocks/Xray on any Linux host
`bash server/own-proxy/install.sh shadowsocks --yes` really downloads
shadowsocks-rust, systemd service, prints your `ss://` link once.
Same for `xray` (VLESS). Paste link in Wicked Connect → system proxy
on → IP moves. Proxy ≠ full-device VPN.

## 8. Backend/admin on Replit — John's existing account, no card
Replit/Cloudflare/Vercel cannot host UDP VPN tunnels (no raw UDP
server) — backend/admin/directory only. One step for John: approve
Muse creating the Wicked backend app on Replit, then set
`ADMIN_TOKEN` + `DATA_FILE` secrets in Replit (never in chat), publish,
`/health` must show the version. Tunnel still needs routes 1–7.

## Proof run in Muse environment, 2026-12-22
- VpnHood SERVER v9.1.902 official: `gen` made access key; `start`
  listening Tcp 0.0.0.0:443 + Udp 7056, "Server is ready!"
- VpnHood CLIENT v9.1.900 official: daemon on 127.0.0.1:4700,
  `profile add` OK, locations US/*; connect blocked by container
  (`nft list tables: Operation not permitted` netlink) — environment
  restriction, not app code. Full tunnel proof needs a real Windows PC.
- Shadowsocks-rust server↔client: PASS — curl through SOCKS5 to local
  target, HTTP 200, 1650 bytes.
- Xray VLESS server↔client: PASS — same test, HTTP 200, 1650 bytes.
- Wicked backend: PASS — `/health` ok version 0.5.8, `/transparency`,
  `/admin/stats` with token.
- WireGuard kernel tunnel here: NOT proven — no wg tools and container
  netlink/TUN restricted (same block as VpnHood connect).

## Honest status
Live now: nothing of John's is live yet — no Wicked server, backend not
deployed. Needs John's PC (routes 3–4 + install proof), or his
account/card (Oracle/VPS), or one Replit approval tap + secrets
(backend). Keep Mullvad $5/mo until install + handshake + IP move +
kill-switch proof + benchmark pass on his PC.
