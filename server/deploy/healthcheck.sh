#!/usr/bin/env bash
# Usage: healthcheck.sh https://backend.example.com
set -euo pipefail
URL="${1:?backend url required}"
curl -fsS "$URL/health" >/dev/null && echo "backend OK: $URL"
curl -fsS "$URL/directory" >/dev/null && echo "directory OK"
