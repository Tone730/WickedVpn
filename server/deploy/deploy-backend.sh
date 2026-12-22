#!/usr/bin/env bash
# Backend deploy automation: update code, restart, health-check, rollback on failure.
# Usage (on server): sudo bash deploy-backend.sh [repo-dir]
set -euo pipefail
REPO="${1:-/opt/wicked-vpn-src}"
[ "$(id -u)" = 0 ] || { echo "Run with sudo."; exit 1; }
[ -d "$REPO/server" ] || { echo "Repo not found at $REPO (clone first)"; exit 1; }
cp -r /opt/wicked-vpn/server /opt/wicked-vpn/server.bak 2>/dev/null || true
cp -r "$REPO/server" /opt/wicked-vpn/
systemctl restart wicked-backend
for i in 1 2 3 4 5; do curl -fsS --max-time 3 http://127.0.0.1:8080/health >/dev/null && { echo "Deploy OK, health green."; exit 0; }; sleep 2; done
echo "Health failed — rolling back."; rm -rf /opt/wicked-vpn/server; mv /opt/wicked-vpn/server.bak /opt/wicked-vpn/server 2>/dev/null || true
systemctl restart wicked-backend; exit 1
