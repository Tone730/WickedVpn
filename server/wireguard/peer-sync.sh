#!/bin/sh
# Run on the WireGuard server (cron every minute): remove only peers explicitly
# listed in the backend's remove array. Never parse keepPeers as removals.
# Env: BACKEND ADMIN_TOKEN SERVER_ID IFACE
set -eu
: "${BACKEND:?}" "${ADMIN_TOKEN:?}"
SERVER_ID="${SERVER_ID:-default}"
IFACE="${IFACE:-wg0}"

plan=$(curl -fsS -X POST "$BACKEND/admin/peer-sync" \
  -H "x-admin-token: $ADMIN_TOKEN" \
  -H 'content-type: application/json' \
  -d "{\"serverId\":\"$SERVER_ID\"}")

# Extract only plan.remove[].publicKey. JSON parsing avoids the old grep bug,
# which also matched keepPeers[].publicKey and removed every active peer.
keys=$(printf '%s' "$plan" | python3 -c '
import json, re, sys
data = json.load(sys.stdin)
if data.get("ok") is not True:
    raise SystemExit("backend returned an unsuccessful peer-sync plan")
for item in data.get("remove", []):
    key = item.get("publicKey", "")
    if not isinstance(key, str) or not re.fullmatch(r"[A-Za-z0-9+/]{43}=", key):
        raise SystemExit("invalid public key in remove list; refusing to apply plan")
    print(key)
')

if [ -n "$keys" ]; then
  printf '%s\n' "$keys" | while IFS= read -r key; do
    [ -n "$key" ] || continue
    if wg show "$IFACE" peers | grep -Fxq "$key"; then
      wg set "$IFACE" peer "$key" remove
      echo "removed revoked peer"
    fi
  done
fi
wg-quick save "$IFACE"
