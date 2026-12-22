# v0.3.5 — real VPN networking (no bs)

## One-click assigned-server connect
`POST /account/connect {accountNumber, deviceId, clientPublicKey, serverId?|country?, pathMtu?, portForward?}`
- Client generates its WireGuard keypair locally; **private key never leaves the PC**.
- Backend verifies access/plan/data-limit/device, picks the least-loaded healthy
  server (or the requested one), refuses honestly if none is provisioned
  (host + `wgPublicKey` set in admin), allocates a tunnel IP from the server
  subnet (default `10.8.0.0/24`, .2–.254), registers the peer, and returns a
  ready full-tunnel config: `AllowedIPs = 0.0.0.0/0, ::/0`, DNS inside the
  tunnel, MTU auto (1500→1420, PPPoE 1492→1412), `PersistentKeepalive = 25`.
- Config passes a leak audit (full v4+v6, DNS IP literals, no script hooks,
  sane MTU) on both backend and client before connecting.
- Server adds the peer via sync: `wg set wg0 peer <pub> allowed-ips <ip>/32`.

## Port forwarding (Basic 1 / Pro 5, Free refused honestly)
`POST /account/port-forward {accountNumber, protocol, internalPort}` or inline
in `/account/connect`. Backend allocates a unique external port (40000–60999)
per server+protocol, 30-day lease, renews on re-request. Server sync applies
real NAT: `nft add rule inet wicked_nat prerouting iifname "eth0" udp dport
<ext> dnat to <tunnelIp>:<int>` + forward accept. Release:
`POST /account/port-forward/release`. Deny/suspend/revoke/data-limit removes
peers **and** forwards; removals queue to the server sync.
Admin: `GET /admin/port-forwards`, `POST /admin/port-forward-sync`.

## Server side (provisioned server, cron every minute, root)
`BACKEND=... ADMIN_TOKEN=... SERVER_ID=us-nyc-1 WAN=eth0 server/wireguard/port-forward-sync.sh`
Applies peer adds/removes + rebuilds the `wicked_nat`/`wicked_filter` nft
tables from the authoritative backend list (structured fields validated
before any command is built).

## Watchdog
Client polls real handshake age: >180s stale = fault (or reconnect when the
toggle is ON), no handshake in 45s = fault/reconnect. Never fakes Connected.

## Honest limits
Needs one provisioned server (public IP, UDP 51820 open, backend deployed,
sync cron) before assigned configs tunnel to Wicked locations. Until then the
home-server config path is the working free tunnel. Kill switch still gated.
