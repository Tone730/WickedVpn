#!/usr/bin/env bash
# Verify a provisioned server; prints public key for Admin. No secrets printed.
set -uo pipefail
fail=0
curl -fsS --max-time 5 http://127.0.0.1:8080/health >/dev/null && echo "backend: OK" || { echo "backend: DOWN"; fail=1; }
systemctl is-active --quiet wicked-backend 2>/dev/null && echo "service: active" || echo "service: not systemd-active (check manually)"
if command -v wg >/dev/null; then wg show wg0 >/dev/null 2>&1 && echo "wireguard wg0: up" || { echo "wireguard wg0: down"; fail=1; }
  PUB=$(wg show wg0 public-key 2>/dev/null || true); [ -n "$PUB" ] && echo "server public key: $PUB"; fi
[ -f /etc/cron.d/wicked-vpn ] && echo "sync cron: installed" || echo "sync cron: missing"
exit $fail
