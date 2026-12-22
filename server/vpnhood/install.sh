#!/usr/bin/env bash
# VpnHood SERVER install helper. Default = dry-run print only.
set -euo pipefail
if [ "${1:-}" != "--yes" ]; then
  cat <<'EOF'
DRY RUN — nothing installed. Official route (review before running):
  https://www.vpnhood.com/vpnhood-server/  (Linux one-command installer / MANAGER via SSH)
Then: generate access key on server, provision into Wicked Core DPAPI vault,
connect, verify IP moves, kill-switch proof. Re-run with --yes only after
reading the official installer yourself.
EOF
  exit 0
fi
echo "Refusing blind curl-pipe install. Download the official installer from vpnhood.com, review it, run it manually." >&2
exit 1
