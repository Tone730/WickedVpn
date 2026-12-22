# v0.5.6 — more proxy + tunnel connections (research + wiring)

John: "Keep adding more proxy connections and more tunnel connections…
keep doing more research and expanding and enhancing everything."

## Wired end-to-end this round (UI → IPC proxy-start → service → bundled
## pinned binary → local port answers = ready; IP-move check = protected)

| Engine | Version | License | Local | Needs |
|---|---|---|---|---|
| wstunnel | 11.1.0 | BSD-3-Clause | SOCKS5 127.0.0.1:10812 | your `wstunnel server` (wss://) |
| chisel | 1.13.1 | MIT | SOCKS5 127.0.0.1:10813 | your `chisel server --socks5` (https://) |
| dnscrypt-proxy | 2.1.22 | ISC | DNS 127.0.0.1:5353 | nothing (public resolvers, DNSSEC/no-log) |

SHA-256 pinned in `src/lib/methods4.ts` + `ci/windows-build.yml`; build
fails on mismatch. Licenses copied beside binaries. Plain ws/http relay
URLs refused. Chisel auth rides the local process argv (visible to local
admin tools) — use a dedicated password. Proxy ≠ full-device; DNSCrypt
is DNS-only. No public relay is bundled or scraped — own server only.

Also wired: **Hysteria2 port hopping** (`mport=20000-30000` in the link
→ server range in client YAML, TS + C#), **auto-failover chain** decision
engine (OFF by default, anti-flap streak, never switches to unhealthy),
**measured tools** (throughput from real bytes/time, captive-portal
classify, MTU probe picker, IPv6-leak verdict — unknown stays unknown).

## Validate + export (GPL engines deliberately not bundled)

- **TUIC v5 / NaiveProxy / sing-box**: sing-box and the TUIC client are
  GPL-3.0 (sing-box adds a name clause). Bundling them in a sellable app
  requires GPL source-offer compliance — lawyer review first. Instead:
  links validated in-app, **sing-box TUIC config export** (SOCKS5
  127.0.0.1:10814) so John can run sing-box himself today.
- Brook (GPL), ShadowsocksR (GPL legacy), mihomo (GPL): guide only.

## Catalog (in-app, honest wiring + license + official link)

SOCKS4/4a/5, HTTP/HTTPS CONNECT, Shadowsocks 2022 (wired), SSR, TUIC,
Hysteria1→2, Naive, Brook, GOST (MIT, next bundle candidate), sing-box,
MTProto (Telegram-only), Dante/3proxy self-host, L2TP/IPsec (legacy
warning), QUIC tunnels (MASQUE/WARP, Hysteria2, TUIC, AmneziaWG),
WireGuard-over-WS/TCP obfuscation (wstunnel/chisel), Yggdrasil, Nebula,
EasyTier, Snowflake/WebTunnel (bundled with Tor). Plus everything from
v0.5.5 matrix: WireGuard, home, OpenVPN, AmneziaWG, IKEv2, SSTP, Tor,
Shadowsocks, Xray VLESS/VMess/Trojan, Hysteria2, WARP, VpnHood, mesh
(Tailscale/NetBird/ZeroTier/Headscale), providers, Outline.

## Honest limits

Not working-proven on John's PC. Keep Mullvad $5/mo until install +
handshake + IP-pin move + kill-switch proof + benchmark pass there.
First real Wicked server, deployed backend, payments, lawyer (incl.
GPL/LGPL engine compliance), signing, audit remain non-code gates.
Workflow note: CI copy in `ci/windows-build.yml` gained the
wstunnel/chisel/DNSCrypt bundle step — John must re-paste it into
`.github/workflows/windows-build.yml` before merging, or the EXE ships
without the three new engines (app reports not-bundled honestly).

## VpnHood finished (John: "You finish VpnHood yourself")
Audit: engine adapter (VpnHoodClient + WinTun, pinned 9.1.905) and DPAPI
vault already existed; missing was provision/connect wiring + consent
model. Now: UI key import (vh: keys accepted) → IPC vpnhood-provision →
DPAPI vault (never shown/stored by UI) → consent checkbox (no proven
kill switch, same honest model as WireGuard own-tunnel) → IPC connect →
VpnHoodClient.Connect → Connected only on completion; status/disconnect
wired; cleanup disposes client+adapter. Without consent it still fails
closed. Server: server/vpnhood/install.sh --yes downloads the official
installer (SHA-256 printed), runs -q (systemd VpnHoodServer, 443 tcp+udp),
opens ufw/firewalld, prints vhserver gen command. LGPL-2.1 notices above.
Unproven on John's PC until his server + key + IP-move proof.
