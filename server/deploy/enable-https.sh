#!/usr/bin/env bash
# Enable HTTPS via Caddy for $DOMAIN -> backend :8080. Needs DNS pointing here first.
set -euo pipefail
[ -n "${DOMAIN:-}" ] || { echo "Set DOMAIN=vpn.yourdomain.com"; exit 1; }
[ "$(id -u)" = 0 ] || { echo "Run with sudo."; exit 1; }
command -v caddy >/dev/null || { apt-get update -y && apt-get install -y caddy; }
printf '%s {\n reverse_proxy 127.0.0.1:8080\n}\n' "$DOMAIN" > /etc/caddy/Caddyfile
systemctl restart caddy
echo "HTTPS for $DOMAIN via Caddy (auto cert). Verify: curl https://$DOMAIN/health"
