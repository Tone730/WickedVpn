#!/usr/bin/env bash
# Wicked server update (run as root on the VPS, from the cloned repo):
#   bash server/deploy/update-server.sh
# Idempotent. Wires auto-provisioning end to end:
#  - backend self-registers this server (host + WireGuard public key)
#  - HTTPS via Caddy + sslip.io hostname (real Let's Encrypt cert, no
#    domain purchase; account numbers never travel over plain HTTP)
#  - peer-sync every 10s (adds provisioned peers, removes revoked)
#  - owner account created once + granted pro; number printed + saved
#    root-only at /etc/wicked-vpn/owner-account.txt (type it in the app once)
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Run as root."; exit 1; }
REPO_DIR="$(cd "$(dirname "$0")/../.." && pwd)"
HOST_IP="$(curl -fsS --max-time 5 https://api.ipify.org || hostname -I | awk '{print $1}')"
[ -n "$HOST_IP" ] || { echo "Cannot detect public IP."; exit 1; }
WG_PUB="$(wg show wg0 public-key)"
SSLIP_HOST="$(echo "$HOST_IP" | tr '.' '-').sslip.io"
mkdir -p /etc/wicked-vpn /var/lib/wicked-vpn /opt/wicked-vpn
cp -r "$REPO_DIR/server" /opt/wicked-vpn/
chown -R wicked:wicked /var/lib/wicked-vpn 2>/dev/null || true
ENV_FILE=/etc/wicked-vpn/backend.env
touch "$ENV_FILE"; chmod 600 "$ENV_FILE"
set_env() { # key value — replace or append, never duplicate
  if grep -q "^$1=" "$ENV_FILE"; then
    sed -i "s|^$1=.*|$1=$2|" "$ENV_FILE"
  else echo "$1=$2" >> "$ENV_FILE"; fi
}
grep -q '^PORT=' "$ENV_FILE" || echo "PORT=8080" >> "$ENV_FILE"
grep -q '^DATA_FILE=' "$ENV_FILE" || echo "DATA_FILE=/var/lib/wicked-vpn/data.json" >> "$ENV_FILE"
grep -q '^ADMIN_TOKEN=' "$ENV_FILE" || echo "ADMIN_TOKEN=$(openssl rand -hex 32)" >> "$ENV_FILE"
# Proper Ed25519 PKCS8 key (old one-click wrote raw random bytes — invalid).
if ! grep -q '^ACCESS_PRIVATE_KEY_B64=' "$ENV_FILE"; then
  KEY="$(node -e 'const{generateKeyPairSync}=require("node:crypto");const{privateKey}=generateKeyPairSync("ed25519");console.log(privateKey.export({format:"der",type:"pkcs8"}).toString("base64"))')"
  echo "ACCESS_PRIVATE_KEY_B64=$KEY" >> "$ENV_FILE"
fi
set_env WICKED_SERVER_ID wicked-1
set_env WICKED_SERVER_HOST "$HOST_IP"
set_env WICKED_SERVER_PORT "$(wg show wg0 listen-port)"
set_env WICKED_SERVER_WG_PUBLIC_KEY "$WG_PUB"
set_env WICKED_SERVER_CITY "Wicked server"
set_env WICKED_SERVER_COUNTRY "United States"
# Backend service + 10s peer-sync timer (replaces 1-min cron).
cp "$REPO_DIR/server/deploy/wicked-backend.service" /etc/systemd/system/
cat > /usr/local/bin/wicked-sync <<'SYNC'
#!/usr/bin/env bash
set -euo pipefail
set -a; . /etc/wicked-vpn/backend.env; set +a
export BACKEND=http://127.0.0.1:8080 SERVER_ID=wicked-1
bash /opt/wicked-vpn/server/wireguard/peer-sync.sh
bash /opt/wicked-vpn/server/wireguard/port-forward-sync.sh || true
SYNC
chmod 700 /usr/local/bin/wicked-sync
cat > /etc/systemd/system/wicked-sync.service <<'UNIT'
[Unit]
Description=Wicked peer sync (provision + revoke)
After=network-online.target wicked-backend.service
[Service]
Type=oneshot
ExecStart=/usr/local/bin/wicked-sync
UNIT
cat > /etc/systemd/system/wicked-sync.timer <<'UNIT'
[Unit]
Description=Run Wicked peer sync every 10 seconds
[Timer]
OnBootSec=15s
OnUnitActiveSec=10s
Unit=wicked-sync.service
[Install]
WantedBy=timers.target
UNIT
# HTTPS front door: Caddy + Let's Encrypt for the sslip.io hostname.
if ! command -v caddy >/dev/null; then
  apt-get update -y && DEBIAN_FRONTEND=noninteractive apt-get install -y caddy
fi
printf '%s {\n reverse_proxy 127.0.0.1:8080\n}\n' "$SSLIP_HOST" > /etc/caddy/Caddyfile
if command -v ufw >/dev/null && ufw status 2>/dev/null | grep -q '^Status: active'; then
  ufw allow 80/tcp comment 'Wicked HTTPS cert' || true
  ufw allow 443/tcp comment 'Wicked backend HTTPS' || true
fi
systemctl daemon-reload
systemctl enable --now wicked-backend wicked-sync.timer caddy
systemctl restart wicked-backend caddy
sleep 2
curl -fsS --max-time 5 http://127.0.0.1:8080/health; echo
# Owner account: create once, grant pro, save root-only.
OWNER_FILE=/etc/wicked-vpn/owner-account.txt
if [ ! -f "$OWNER_FILE" ]; then
  set -a; . "$ENV_FILE"; set +a
  ACCT_JSON="$(curl -fsS -X POST http://127.0.0.1:8080/account -H 'content-type: application/json' -d '{}')"
  ACCT="$(printf '%s' "$ACCT_JSON" | node -e 'let r="";process.stdin.on("data",c=>r+=c).on("end",()=>console.log(JSON.parse(r).accountNumber))')"
  curl -fsS -X POST http://127.0.0.1:8080/admin/plan -H "x-admin-token: $ADMIN_TOKEN" \
    -H 'content-type: application/json' \
    -d "{\"accountNumber\":\"$ACCT\",\"plan\":\"pro\"}" >/dev/null
  umask 077; printf '%s\n' "$ACCT" > "$OWNER_FILE"; chmod 600 "$OWNER_FILE"
  echo "Owner account created and granted pro."
fi
echo "Backend HTTPS: https://$SSLIP_HOST"
echo "Your Wicked account number (type once in the app): $(cat "$OWNER_FILE")"
echo "Then in WickedVpn: CONNECT -> Wicked server automatic -> Connect automatically."
