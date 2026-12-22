#!/usr/bin/env bash
# Daily backup of backend data (account hashes/plans only, no traffic logs exist).
set -euo pipefail
SRC="${DATA_FILE:-/var/lib/wicked-vpn/data.json}"
DEST="${1:-/var/backups/wicked-vpn}"
mkdir -p "$DEST"
[ -f "$SRC" ] || { echo "No data file at $SRC"; exit 1; }
cp "$SRC" "$DEST/data-$(date +%F).json"
find "$DEST" -name 'data-*.json' -mtime +14 -delete
echo "Backup written to $DEST"
