#!/usr/bin/env bash
# Verify a provisioned server; prints public key, never private material.
set -euo pipefail
curl -fsS --max-time 5 http://127.0.0.1:8080/health >/dev/null
echo "backend: OK"
systemctl is-active --quiet wicked-backend
echo "backend service: active"
systemctl is-active --quiet wg-quick@wg0
wg show wg0 >/dev/null
echo "wireguard wg0: active"
PORT="$(wg show wg0 listen-port)"
echo "wireguard UDP port: $PORT"
PUB="$(wg show wg0 public-key)"
[ -n "$PUB" ] || { echo "WireGuard public key unavailable." >&2; exit 1; }
echo "server public key: $PUB"
[ -f /etc/cron.d/wicked-vpn ] || { echo "sync cron: missing" >&2; exit 1; }
echo "sync cron: installed"
