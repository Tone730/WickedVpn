#!/usr/bin/env bash
# Wicked VPN first-server one-click (Ubuntu/Debian VPS or home Linux box).
# Usage: sudo bash one-click.sh [wg-port]
set -euo pipefail
PORT="${1:-51820}"
case "$PORT" in ''|*[!0-9]*) echo "WireGuard port must be numeric." >&2; exit 2;; esac
[ "$PORT" -ge 1 ] && [ "$PORT" -le 65535 ] || { echo "WireGuard port must be 1-65535." >&2; exit 2; }
[ "$(id -u)" = 0 ] || { echo "Run with sudo."; exit 1; }
apt-get update -y
DEBIAN_FRONTEND=noninteractive apt-get install -y wireguard nftables fail2ban curl nodejs openssl
SCRIPT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
REPO_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
# Do not hide WireGuard failures: a backend-only "success" is not a VPN.
bash "$SCRIPT_DIR/wireguard/install.sh" "$PORT"
id wicked >/dev/null 2>&1 || useradd --system --home /var/lib/wicked-vpn --shell /usr/sbin/nologin wicked
mkdir -p /etc/wicked-vpn /var/lib/wicked-vpn /opt/wicked-vpn
cp -r "$REPO_DIR/server" /opt/wicked-vpn/
chown -R wicked:wicked /var/lib/wicked-vpn
if [ ! -f /etc/wicked-vpn/backend.env ]; then
  umask 077
  { echo "PORT=8080"
    echo "ADMIN_TOKEN=$(openssl rand -hex 32)"
    echo "DATA_FILE=/var/lib/wicked-vpn/data.json"
    echo "ACCESS_PRIVATE_KEY_B64=$(node -e 'const{generateKeyPairSync}=require("node:crypto");const{privateKey}=generateKeyPairSync("ed25519");console.log(privateKey.export({format:"der",type:"pkcs8"}).toString("base64"))')"
  } > /etc/wicked-vpn/backend.env
  chmod 600 /etc/wicked-vpn/backend.env
  echo "Created /etc/wicked-vpn/backend.env; read the admin token locally."
fi
cp "$SCRIPT_DIR/deploy/wicked-backend.service" /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now wicked-backend
cat > /usr/local/bin/wicked-sync <<'SYNC'
#!/usr/bin/env bash
set -euo pipefail
set -a; . /etc/wicked-vpn/backend.env; set +a
export BACKEND=http://127.0.0.1:8080
bash /opt/wicked-vpn/server/wireguard/peer-sync.sh
bash /opt/wicked-vpn/server/wireguard/port-forward-sync.sh
SYNC
chmod 700 /usr/local/bin/wicked-sync
cat > /etc/cron.d/wicked-vpn <<CRON
* * * * * root /usr/local/bin/wicked-sync >/dev/null 2>&1
17 3 * * * root bash /opt/wicked-vpn/server/deploy/backup.sh >/dev/null 2>&1
CRON
sleep 1
curl -fsS --max-time 5 http://127.0.0.1:8080/health >/dev/null
systemctl is-active --quiet wg-quick@wg0
wg show wg0 >/dev/null
echo "Backend health: OK"
echo "WireGuard: active on UDP $PORT."
echo "REQUIRED: open UDP $PORT inbound in the VPS CLOUD firewall panel."
echo "IONOS allows only TCP 22/80/443/8443/8447 by default; without UDP $PORT the tunnel handshake times out."
bash "$SCRIPT_DIR/deploy/update-server.sh"
