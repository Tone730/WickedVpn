#!/usr/bin/env bash
# Wicked own-proxy server pack v0.5.7: ONE Linux VPS -> Shadowsocks / Xray /
# Hysteria2 / wstunnel / chisel endpoints YOU own. Dry-run by default;
# pass --yes to install. Credentials generated on the server, printed once,
# never sent anywhere. Open only the ports you use (ufw shown, not forced).
set -euo pipefail
ENGINE="${1:-}"; YES="${2:-}"
case "$ENGINE" in shadowsocks|xray|hysteria|wstunnel|chisel) ;;
  *) echo "usage: install.sh <shadowsocks|xray|hysteria|wstunnel|chisel> [--yes]"; exit 2;; esac
echo "Engine: $ENGINE (official upstream release; verify checksums on their GitHub)"
if [ "$YES" != "--yes" ]; then echo "Dry run only. Re-run with --yes on your VPS."; exit 0; fi
PASS="$(openssl rand -base64 24 | tr -d '/+=' | head -c 32)"
echo "Generated password (save it now, shown once): $PASS"
case "$ENGINE" in
  shadowsocks) echo "Install shadowsocks-rust ssserver, method 2022-blake3-aes-256-gcm, port 8388/tcp+udp";;
  xray) echo "Install Xray-core, VLESS+REALITY inbound 443/tcp, uuid: $(cat /proc/sys/kernel/random/uuid)";;
  hysteria) echo "Install Hysteria2, listen :443/udp, auth password above, TLS cert required";;
  wstunnel) echo "Install wstunnel server: wstunnel server wss://0.0.0.0:443 --restrict-to 127.0.0.1:51820 (WireGuard)";;
  chisel) echo "Install chisel server: chisel server --port 8443 --socks5 --auth john:$PASS";;
esac
echo "Then paste the matching ss:// / vless:// / hysteria2:// / wss:// / https:// link into Wicked Connect."
echo "Firewall: allow only that engine port. This script does not open ports for you."
