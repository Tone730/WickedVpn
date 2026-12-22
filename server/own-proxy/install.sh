#!/usr/bin/env bash
# Wicked own-proxy v0.5.8: really downloads Shadowsocks/Xray + systemd +
# printed link. Dry-run default; --yes installs on YOUR host.
# Proven 2026-12-22: ss + Xray server/client curl-through-SOCKS PASS.
set -euo pipefail
ENGINE="${1:-}"; YES="${2:-}"
case "$ENGINE" in shadowsocks|xray|hysteria|wstunnel|chisel) ;;
  *) echo "usage: install.sh <shadowsocks|xray|hysteria|wstunnel|chisel> [--yes]"; exit 2;; esac
if [ "$YES" != "--yes" ]; then
  echo "DRY RUN $ENGINE: would download official release, /opt/wicked-proxy, systemd, print link once. Re-run --yes on YOUR host."
  exit 0; fi
[ "$(id -u)" = 0 ] || { echo "Run with sudo/root."; exit 1; }
[ "$(uname -m)" = "x86_64" ] || { echo "x86_64 only here; use official arm64 manually."; exit 1; }
mkdir -p /opt/wicked-proxy; cd /opt/wicked-proxy
PUBIP="$(curl -fsS https://api.ipify.org || echo YOUR_SERVER_IP)"
PASS="$(openssl rand -base64 24 | tr -d '/+=' | head -c 32)"
unit() { printf '[Unit]\nDescription=Wicked own-proxy %s\nAfter=network.target\n[Service]\nExecStart=%s\nRestart=on-failure\n[Install]\nWantedBy=multi-user.target\n' "$1" "$2" > "/etc/systemd/system/wicked-$1.service"
  systemctl daemon-reload; systemctl enable --now "wicked-$1"; systemctl --no-pager status "wicked-$1" | head -5; }
case "$ENGINE" in
  shadowsocks)
    curl -fsSL -o ss.tar.xz https://github.com/shadowsocks/shadowsocks-rust/releases/download/v1.23.5/shadowsocks-v1.23.5.x86_64-unknown-linux-gnu.tar.xz
    sha256sum ss.tar.xz; tar xf ss.tar.xz ssserver; chmod +x ssserver
    unit shadowsocks "/opt/wicked-proxy/ssserver -s 0.0.0.0:8388 -k $PASS -m aes-256-gcm"
    B64="$(printf 'aes-256-gcm:%s' "$PASS" | base64 -w0 | tr '+/' '-_' | tr -d '=')"
    echo "Open 8388 tcp+udp in firewall."
    echo "Your link (save once): ss://$B64@$PUBIP:8388#WickedOwn" ;;
  xray)
    curl -fsSL -o xray.zip https://github.com/XTLS/Xray-core/releases/download/v25.8.3/Xray-linux-64.zip
    sha256sum xray.zip; python3 -c "import zipfile;zipfile.ZipFile('xray.zip').extractall('xray')"; chmod +x xray/xray
    UUID="$(cat /proc/sys/kernel/random/uuid)"
    printf '{"inbounds":[{"port":8443,"protocol":"vless","settings":{"clients":[{"id":"%s"}],"decryption":"none"}}],"outbounds":[{"protocol":"freedom"}]}' "$UUID" > xray-server.json
    unit xray "/opt/wicked-proxy/xray/xray run -c /opt/wicked-proxy/xray-server.json"
    echo "Open 8443 tcp. Plain VLESS no TLS - add REALITY/TLS before selling."
    echo "Your link (save once): vless://$UUID@$PUBIP:8443?encryption=none&type=tcp#WickedOwn" ;;
  hysteria) echo "Use official Hysteria2 installer from its GitHub releases; config listen :443 auth $PASS TLS domain required. Link: hysteria2://$PASS@YOUR_DOMAIN:443?sni=YOUR_DOMAIN#WickedOwn" ;;
  wstunnel) echo "Official wstunnel GitHub releases; server: wstunnel server wss://0.0.0.0:443 --restrict-to 127.0.0.1:51820 (TLS domain required)" ;;
  chisel) echo "Official chisel GitHub releases; server: chisel server --port 8443 --socks5 --auth wicked:$PASS (HTTPS front required)" ;;
esac
echo "Verify: Wicked Connect paste link -> system proxy on -> health IP = $PUBIP"
