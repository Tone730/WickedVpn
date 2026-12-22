#!/usr/bin/env bash
# Provision first Wicked server (idempotent). Usage: sudo bash provision-first-server.sh [wg-port] [--dry-run]
set -euo pipefail
PORT="${1:-51820}"; DRY="${2:-}"
case "$PORT" in ''|*[!0-9]*) echo "Port must be a number"; exit 1;; esac
[ "$PORT" -ge 1024 ] && [ "$PORT" -le 65535 ] || { echo "Port 1024-65535"; exit 1; }
if [ "$DRY" = "--dry-run" ]; then echo "DRY RUN: would install WireGuard+backend on UDP $PORT, sync crons, verify health. Nothing changed."; exit 0; fi
[ "$(id -u)" = 0 ] || { echo "Run with sudo."; exit 1; }
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
bash "$SCRIPT_DIR/one-click.sh" "$PORT"
bash "$SCRIPT_DIR/verify-server.sh" || true
echo "Provisioned. Open UDP $PORT in cloud firewall/router. Add server in Admin with public key from verify output."
