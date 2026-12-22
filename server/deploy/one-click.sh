#!/usr/bin/env bash
# Wicked VPN first-server one-click (Ubuntu/Debian VPS or home Linux box).
# Usage: sudo bash one-click.sh [wg-port]
# Installs: WireGuard server pack + backend as a systemd service +
# peer-sync/port-forward cron + daily backup. Generates ADMIN_TOKEN into
# /etc/wicked-vpn/backend.env (chmod 600) if absent — read it there, it is
# never printed to logs. Honest: you still need a public IP / UDP
# port-forward and a domain+TLS (Caddyfile.example) for the backend.
set -euo pipefail
PORT="${1:-51820}"
[ "$(id -u)" = 0 ] || { echo "Run with sudo."; exit 1; }
apt-get update -y && apt-get install -y wireguard nftables fail2ban curl nodejs openssl
SCRIPT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
REPO_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
bash "$SCRIPT_DIR/wireguard/install.sh" "$PORT" || true
id wicked >/dev/null 2>&1 || useradd --system --home /var/lib/wicked-vpn --shell /usr/sbin/nologin wicked
mkdir -p /etc/wicked-vpn /var/lib/wicked-vpn /opt/wicked-vpn
cp -r "$REPO_DIR/server" /opt/wicked-vpn/
chown -R wicked:wicked /var/lib/wicked-vpn
if [ ! -f /etc/wicked-vpn/backend.env ]; then
  umask 077
  { echo "PORT=8080"
    echo "ADMIN_TOKEN=$(openssl rand -hex 32)"
    echo "DATA_FILE=/var/lib/wicked-vpn/data.json"
    echo "ACCESS_PRIVATE_KEY_B64=$(openssl rand -base64 32 | tr -d '\n')"
  } > /etc/wicked-vpn/backend.env
  echo "Created /etc/wicked-vpn/backend.env (admin token inside, chmod 600)."
fi
cp "$SCRIPT_DIR/deploy/wicked-backend.service" /etc/systemd/system/
systemctl daemon-reload && systemctl enable --now wicked-backend
# Server sync crons: apply peer removals + port-forward NAT from backend.
cat > /usr/local/bin/wicked-sync <<'SYNC'
#!/usr/bin/env bash
set -a; . /etc/wicked-vpn/backend.env; set +a
export BACKEND=http://127.0.0.1:8080
bash /opt/wicked-vpn/server/wireguard/peer-sync.sh || true
bash /opt/wicked-vpn/server/wireguard/port-forward-sync.sh || true
SYNC
chmod +x /usr/local/bin/wicked-sync
cat > /etc/cron.d/wicked-vpn <<CRON
* * * * * root /usr/local/bin/wicked-sync >/dev/null 2>&1
17 3 * * * root bash /opt/wicked-vpn/server/deploy/backup.sh >/dev/null 2>&1
CRON
sleep 1; curl -fsS http://127.0.0.1:8080/health >/dev/null && echo "Backend health OK on :8080"
echo "WireGuard: open $PORT/udp in cloud firewall / router port-forward."
echo "Next: docs/FULL_USE_GUIDE.md — add this server in Admin, approve account, connect."
