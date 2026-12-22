#!/usr/bin/env bash
# Provision first Wicked server (idempotent). Usage: sudo bash provision-first-server.sh [wg-port] [--dry-run]
set -euo pipefail
PORT="${1:-51820}"; DRY="${2:-}"
case "$PORT" in ''|*[!0-9]*) echo "Port must be numeric"; exit 2;; esac
[ "$PORT" -ge 1 ] && [ "$PORT" -le 65535 ] || { echo "Port 1-65535"; exit 2; }
if [ "$DRY" = "--dry-run" ]; then
  echo "DRY RUN: would install WireGuard+backend on UDP $PORT, configure Wicked-owned IPv4 NAT, sync crons, and verify health. Nothing changed."
  exit 0
fi
[ "$(id -u)" = 0 ] || { echo "Run with sudo."; exit 1; }
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
bash "$SCRIPT_DIR/one-click.sh" "$PORT"
bash "$SCRIPT_DIR/verify-server.sh"
echo "Provisioned. Open UDP $PORT in the cloud firewall/router."
