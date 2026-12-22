#!/usr/bin/env bash
set -euo pipefail
# Usage: bash add-client.sh <name> <server-public-host-or-ip>
NAME=${1:?name}; HOST=${2:?public host}; umask 077
KEY=$(wg genkey); PUB=$(echo "$KEY" | wg pubkey); PSK=$(wg genpsk)
N=$(( $(grep -c '^\[Peer\]' /etc/wireguard/wg0.conf || true) + 2 ))
cat >> /etc/wireguard/wg0.conf <<CONF

[Peer]
# $NAME
PublicKey = $PUB
PresharedKey = $PSK
AllowedIPs = 10.8.0.$N/32
CONF
wg syncconf wg0 <(wg-quick strip wg0)
cat <<CONF
[Interface]
PrivateKey = $KEY
Address = 10.8.0.$N/32
DNS = 10.8.0.1
[Peer]
PublicKey = $(cat /etc/wireguard/server.pub)
PresharedKey = $PSK
Endpoint = $HOST:51820
AllowedIPs = 0.0.0.0/0, ::/0
PersistentKeepalive = 25
CONF
