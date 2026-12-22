#!/usr/bin/env bash
set -euo pipefail
# Usage: sudo bash add-client.sh <name> <server-public-host-or-ip>
NAME="${1:?Usage: add-client.sh <name> <server-public-host-or-ip>}"
HOST="${2:?Usage: add-client.sh <name> <server-public-host-or-ip>}"
IFACE="${IFACE:-wg0}"
command -v wg >/dev/null
wg show "$IFACE" >/dev/null
PORT="$(wg show "$IFACE" listen-port)"
SERVER_PUB="$(wg show "$IFACE" public-key)"
[ -n "$PORT" ] && [ -n "$SERVER_PUB" ] || { echo "Could not read active WireGuard listener." >&2; exit 1; }
umask 077
KEY="$(wg genkey)"
PUB="$(printf '%s' "$KEY" | wg pubkey)"
PSK="$(wg genpsk)"
N="$(( $(grep -c '^\[Peer\]' "/etc/wireguard/$IFACE.conf" || true) + 2 ))"
[ "$N" -le 254 ] || { echo "Wicked IPv4 client pool is full." >&2; exit 1; }
cat >> "/etc/wireguard/$IFACE.conf" <<CONF

[Peer]
# $NAME
PublicKey = $PUB
PresharedKey = $PSK
AllowedIPs = 10.8.0.$N/32
CONF
wg syncconf "$IFACE" <(wg-quick strip "$IFACE")
cat <<CONF
[Interface]
PrivateKey = $KEY
Address = 10.8.0.$N/32
DNS = 1.1.1.1
[Peer]
PublicKey = $SERVER_PUB
PresharedKey = $PSK
Endpoint = $HOST:$PORT
AllowedIPs = 0.0.0.0/0
PersistentKeepalive = 25
CONF
echo "# IPv6 is deliberately excluded until server-side IPv6 routing and leak tests are complete." >&2
