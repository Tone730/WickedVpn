#!/usr/bin/env bash
set -euo pipefail
# Wicked VPN WireGuard server installer (Debian/Ubuntu). Run as root on YOUR VPS.
apt-get update && apt-get install -y wireguard nftables fail2ban qrencode
umask 077; mkdir -p /etc/wireguard
[ -f /etc/wireguard/server.key ] || wg genkey > /etc/wireguard/server.key
wg pubkey < /etc/wireguard/server.key > /etc/wireguard/server.pub
IFACE=$(ip route show default | awk '{print $5; exit}')
cat > /etc/wireguard/wg0.conf <<CONF
[Interface]
Address = 10.8.0.1/24, fd08::1/64
ListenPort = 51820
PrivateKey = $(cat /etc/wireguard/server.key)
PostUp = nft -f /etc/nftables-wicked.conf
PostDown = nft flush ruleset
CONF
sed "s/__IFACE__/$IFACE/" "$(dirname "$0")/nftables-wicked.conf" > /etc/nftables-wicked.conf
cp "$(dirname "$0")/fail2ban-wicked.local" /etc/fail2ban/jail.d/wicked.local
echo 'net.ipv4.ip_forward=1
net.ipv6.conf.all.forwarding=1
net.ipv4.tcp_syncookies=1
net.ipv4.conf.all.rp_filter=1' > /etc/sysctl.d/99-wicked.conf
sysctl --system >/dev/null
systemctl enable --now wg-quick@wg0 fail2ban
echo "Wicked WireGuard up on UDP 51820. Server public key: $(cat /etc/wireguard/server.pub)"
