#!/usr/bin/env bash
# Wicked VPN server one-click deploy (Ubuntu/Debian VPS or home Linux box).
# Usage: sudo bash one-click.sh [port]   — installs WireGuard server pack
# + backend. Honest: you still need a public IP / port-forward (UDP) and
# your own domain/TLS for the backend. No fake locations are created.
set -euo pipefail
PORT="${1:-51820}"
[ "$(id -u)" = 0 ] || { echo "Run with sudo."; exit 1; }
apt-get update -y && apt-get install -y wireguard nftables fail2ban curl nodejs
SCRIPT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
bash "$SCRIPT_DIR/wireguard/install.sh" "$PORT" || true
echo "WireGuard port: $PORT/udp — open it in your cloud firewall / router."
echo "Backend: cd server/backend && ADMIN_TOKEN=<set-a-long-random> PORT=8080 node index.mjs"
echo "Next: docs/LAUNCH_CHECKLIST.md"
