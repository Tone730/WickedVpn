#!/bin/sh
# Run on the WireGuard server (cron every minute): ask backend who may stay,
# remove everyone else. This is what makes admin deny/revoke actually kill
# the tunnel. Env: BACKEND=https://... ADMIN_TOKEN=... SERVER_ID=default IFACE=wg0
set -eu
: "${BACKEND:?}" "${ADMIN_TOKEN:?}"; SERVER_ID="${SERVER_ID:-default}"; IFACE="${IFACE:-wg0}"
plan=$(curl -fsS -X POST "$BACKEND/admin/peer-sync" -H "x-admin-token: $ADMIN_TOKEN" \
  -H 'content-type: application/json' -d "{\"serverId\":\"$SERVER_ID\"}")
# Extract remove publicKeys without jq dependency
echo "$plan" | tr ',' '\n' | grep -o '"publicKey":"[^"]*"' | cut -d'"' -f4 | while read -r key; do
  # Only keys in the remove list appear after "remove" in our JSON; keep list is plain strings.
  wg set "$IFACE" peer "$key" remove || true
  echo "removed peer $key"
done
wg-quick save "$IFACE" || true
