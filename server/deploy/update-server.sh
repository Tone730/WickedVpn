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
command -v wg >/dev/null || { echo "WireGuard not installed — run one-click.sh first."; exit 1; }
wg show wg0 >/dev/null 2>&1 || { echo "wg0 is not up — run one-click.sh first."; exit 1; }
command -v node >/dev/null || apt-get update -y && apt-get install -y nodejs
id wicked >/dev/null 2>&1 || useradd --system --home /var/lib/wicked-vpn --shell /usr/sbin/nologin wicked
WG_PUB="$(wg show wg0 public-key)"
SSLIP_HOST="$(echo "$HOST_IP" | tr '.' '-').sslip.io"
mkdir -p /etc/wicked-vpn /var/lib/wicked-vpn /opt/wicked-vpn
cp -r "$REPO_DIR/server" /opt/wicked-vpn/
chown -R wicked:wicked /var/lib/wicked-vpn 2>/dev/null || true
ENV_FILE=/etc/wicked-vpn/backend.env
touch "$ENV_FILE"; chmod 600 "$ENV_FILE"
set_env() { # key value — replace or append, quoted so sourcing is safe
  local q="\"$2\""
  grep -v "^$1=" "$ENV_FILE" > "$ENV_FILE.tmp" || true
  mv "$ENV_FILE.tmp" "$ENV_FILE"; chmod 600 "$ENV_FILE"
  echo "$1=$q" >> "$ENV_FILE"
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
# v0.7.8: real egress interface (IONOS is ens6, not eth0). Directory and
# port-forward rules must name the true WAN; main NAT was rendered by
# install.sh with the detected interface — re-render + reload it here if
# it ever disagrees, without restarting WireGuard or dropping peers.
WAN_IFACE="$(ip -4 route show default | awk 'NR==1 {print $5}')"
if [ -n "$WAN_IFACE" ]; then
  set_env WICKED_SERVER_WAN_IFACE "$WAN_IFACE"
  if [ -f /etc/nftables-wicked.conf ] && ! grep -q "oifname \"$WAN_IFACE\"" /etc/nftables-wicked.conf; then
    sed -e "s/__IFACE__/$WAN_IFACE/g" -e "s/__PORT__/$(wg show wg0 listen-port)/g" \
      "$REPO_DIR/server/wireguard/nftables-wicked.conf" > /etc/nftables-wicked.conf
    nft delete table ip wicked_nat 2>/dev/null || true
    nft -f /etc/nftables-wicked.conf
    echo "NAT re-rendered for WAN interface $WAN_IFACE."
  fi
fi
# Backend service + 10s peer-sync timer (replaces 1-min cron).
cp "$REPO_DIR/server/deploy/wicked-backend.service" /etc/systemd/system/
cat > /usr/local/bin/wicked-sync <<'SYNC'
#!/usr/bin/env bash
set -euo pipefail
set -a; . /etc/wicked-vpn/backend.env; set +a
export BACKEND=http://127.0.0.1:8080 SERVER_ID=wicked-1
bash /opt/wicked-vpn/server/wireguard/peer-sync.sh
bash /opt/wicked-vpn/server/wireguard/port-forward-sync.sh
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
# v0.8.7 TCP 443 fallback: wstunnel server (pinned, SHA-256 verified)
# behind Caddy at /wg-tcp, restricted to WireGuard UDP only. Lets
# clients on UDP-blocked networks tunnel over wss://host:443.
# NOTE: server flag is -r (restrict upgrade path prefix); -P is the
# CLIENT flag and wstunnel 11.1.0 server exits on it (crash-loop,
# Caddy 502 on /wg-tcp). Client keeps -P wg-tcp.
WS_VER=11.1.0
WS_SHA=512edf4e7bb64fc133522220123514868fae75b5bae4124b53e396787276aa23
if [ ! -x /usr/local/bin/wstunnel ]; then
  curl -fsSL -o /tmp/wstunnel.tar.gz \
    "https://github.com/erebe/wstunnel/releases/download/v$WS_VER/wstunnel_${WS_VER}_linux_amd64.tar.gz"
  echo "$WS_SHA  /tmp/wstunnel.tar.gz" | sha256sum -c -
  tar -xzf /tmp/wstunnel.tar.gz -C /usr/local/bin wstunnel
  chmod 755 /usr/local/bin/wstunnel
fi
cat > /etc/systemd/system/wicked-wstunnel.service <<UNIT
[Unit]
Description=Wicked WireGuard-over-TCP relay (wstunnel)
After=network-online.target
[Service]
ExecStart=/usr/local/bin/wstunnel server ws://127.0.0.1:18080 --restrict-to 127.0.0.1:$(wg show wg0 listen-port) -r wg-tcp
Restart=on-failure
DynamicUser=yes
NoNewPrivileges=yes
[Install]
WantedBy=multi-user.target
UNIT
printf '%s {\n handle /wg-tcp/* {\n  reverse_proxy 127.0.0.1:18080\n }\n handle {\n  reverse_proxy 127.0.0.1:8080\n }\n}\n' "$SSLIP_HOST" > /etc/caddy/Caddyfile
if command -v ufw >/dev/null && ufw status 2>/dev/null | grep -q '^Status: active'; then
  ufw allow 80/tcp comment 'Wicked HTTPS cert' || true
  ufw allow 443/tcp comment 'Wicked backend HTTPS' || true
  ufw allow "$(wg show wg0 listen-port)/udp" comment 'Wicked WireGuard' || true
fi
systemctl daemon-reload
systemctl enable --now wicked-backend wicked-sync.timer caddy wicked-wstunnel
systemctl restart wicked-backend caddy wicked-wstunnel
sleep 2
curl -fsS --max-time 5 http://127.0.0.1:8080/health; echo
# Prove wstunnel is actually up: a plain GET to its websocket endpoint
# answers 400 "Invalid protocol request" when healthy. Connection
# refused / anything else = service down (Caddy would 502 /wg-tcp).
WS_CODE="$(curl -s -o /dev/null -w '%{http_code}' --max-time 5 http://127.0.0.1:18080/wg-tcp/ || echo 000)"
if [ "$WS_CODE" = "400" ]; then
  echo "TCP 443 relay verified: wstunnel answering on 127.0.0.1:18080 (plain GET 400, as expected)."
else
  echo "ERROR: wstunnel relay NOT answering (plain GET http://127.0.0.1:18080/wg-tcp/ -> $WS_CODE, expected 400)."
  echo "TCP 443 mode will not work. Check: journalctl -u wicked-wstunnel -n 30 --no-pager"
  exit 1
fi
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
if curl -fsS --max-time 10 "https://$SSLIP_HOST/health" >/dev/null; then
  echo "Backend HTTPS verified: https://$SSLIP_HOST"
else
  echo "WARNING: https://$SSLIP_HOST/health did not answer — open ports 80+443 TCP in your host panel, then re-run this script. The app cannot provision until HTTPS works."
fi
echo "Your Wicked account number (type once in the app): $(cat "$OWNER_FILE")"
echo "IMPORTANT: open UDP $(wg show wg0 listen-port) inbound in your VPS CLOUD firewall panel."
echo "IONOS hardware firewall allows only TCP 22/80/443/8443/8447 by default —"
echo "without a UDP $(wg show wg0 listen-port) rule, CONNECT handshakes time out even though HTTPS works."
echo "Then in WickedVpn: CONNECT -> Wicked server automatic -> Connect automatically."
