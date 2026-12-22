#!/usr/bin/env bash
set -euo pipefail
# Install the Wicked-owned WireGuard gateway without flushing or replacing
# firewall rules belonging to Docker, UFW, firewalld, or other services.
PORT="${1:-51820}"
case "$PORT" in ''|*[!0-9]*) echo "WireGuard port must be numeric." >&2; exit 2;; esac
[ "$PORT" -ge 1 ] && [ "$PORT" -le 65535 ] || { echo "WireGuard port must be 1-65535." >&2; exit 2; }
[ "$(id -u)" = 0 ] || { echo "Run as root (sudo)." >&2; exit 1; }
apt-get update
DEBIAN_FRONTEND=noninteractive apt-get install -y wireguard nftables fail2ban
IFACE="$(ip -4 route show default | awk 'NR==1 {print $5}')"
[ -n "$IFACE" ] || { echo "Cannot detect the default IPv4 egress interface." >&2; exit 1; }
command -v wg >/dev/null
umask 077
mkdir -p /etc/wireguard
[ -f /etc/wireguard/server.key ] || wg genkey > /etc/wireguard/server.key
wg pubkey < /etc/wireguard/server.key > /etc/wireguard/server.pub
# If wg0 already exists, only adopt it when it has Wicked's known tunnel
# address. Preserve every existing peer while replacing unsafe old hooks.
PEERS=""
if [ -e /etc/wireguard/wg0.conf ]; then
  grep -qE '^[[:space:]]*Address[[:space:]]*=[[:space:]]*10\.8\.0\.1/24([,[:space:]]|$)' /etc/wireguard/wg0.conf || {
    echo "/etc/wireguard/wg0.conf exists and is not a recognized Wicked config; refusing to overwrite it." >&2
    exit 1
  }
  CURRENT_PORT="$(awk -F= '/^[[:space:]]*ListenPort[[:space:]]*=/ {gsub(/[[:space:]]/, "", $2); print $2; exit}' /etc/wireguard/wg0.conf)"
  if [ -n "$CURRENT_PORT" ] && [ "$CURRENT_PORT" != "$PORT" ]; then
    echo "Existing Wicked wg0 uses UDP $CURRENT_PORT; rerun with that port or migrate it manually." >&2
    exit 1
  fi
  PEERS="$(awk '/^[[:space:]]*\[Peer\][[:space:]]*$/ {keep=1} keep {print}' /etc/wireguard/wg0.conf)"
fi
# Keep the firewall strictly inside a Wicked-owned table. Never use
# 'flush ruleset': that would destroy unrelated host/container firewall rules.
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
sed -e "s/__IFACE__/$IFACE/g" -e "s/__PORT__/$PORT/g" \
  "$SCRIPT_DIR/nftables-wicked.conf" > /etc/nftables-wicked.conf
{
  cat <<CONF
[Interface]
Address = 10.8.0.1/24
ListenPort = $PORT
PrivateKey = $(cat /etc/wireguard/server.key)
PostUp = nft list table ip wicked_nat >/dev/null 2>&1 && nft delete table ip wicked_nat || true; nft -f /etc/nftables-wicked.conf
PostDown = nft delete table ip wicked_nat 2>/dev/null || true
CONF
  [ -z "$PEERS" ] || printf '\n%s\n' "$PEERS"
} > /etc/wireguard/wg0.conf
chmod 600 /etc/wireguard/wg0.conf /etc/wireguard/server.key
cp "$SCRIPT_DIR/fail2ban-wicked.local" /etc/fail2ban/jail.d/wicked.local
cat > /etc/sysctl.d/99-wicked.conf <<'SYSCTL'
net.ipv4.ip_forward=1
net.ipv4.tcp_syncookies=1
SYSCTL
sysctl --system >/dev/null
# If UFW is active, add only the required UDP listener rule.
if command -v ufw >/dev/null 2>&1 && ufw status 2>/dev/null | grep -q '^Status: active'; then
  ufw allow "$PORT/udp" comment 'Wicked WireGuard'
  ufw route allow in on wg0 out on "$IFACE"
fi
systemctl enable --now fail2ban
systemctl enable wg-quick@wg0
systemctl restart wg-quick@wg0
echo "Wicked WireGuard is active on UDP $PORT via $IFACE."
echo "Server public key: $(cat /etc/wireguard/server.pub)"
echo "IPv4 full-tunnel NAT configured. IPv6 full-tunnel is intentionally not advertised yet."
