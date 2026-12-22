#!/usr/bin/env bash
# VpnHood SERVER install on one Linux VPS (owned location).
# Default: dry-run print. --yes: download official installer to a file,
# show its SHA-256, then run it non-interactively (-q). Official source:
# https://www.vpnhood.com/vpnhood-server/docs/install/linux/
set -euo pipefail
URL="https://github.com/vpnhood/VpnHood.App.Server/releases/latest/download/VpnHoodServer-linux.sh"
if [ "${1:-}" != "--yes" ]; then
  cat <<EOF
DRY RUN — nothing installed.
Would: download $URL, print SHA-256, run it with -q (systemd service
VpnHoodServer, TCP+UDP 443), open 443/tcp+udp in ufw/firewalld if present,
then generate an access key: sudo /opt/VpnHoodServer/vhserver gen
Key starts with vh: — paste it in Wicked Settings v0.5.6 panel (DPAPI
vault), tick consent, Connect VpnHood, verify IP moves.
Re-run with --yes on YOUR VPS (root/sudo, public IP, port 443 free).
EOF
  exit 0
fi
[ "$(id -u)" -eq 0 ] || { echo "Run with sudo/root." >&2; exit 1; }
TMP="$(mktemp /tmp/vpnhood-install.XXXXXX.sh)"
trap 'rm -f "$TMP"' EXIT
curl -fsSL "$URL" -o "$TMP"
echo "Official installer SHA-256:"; sha256sum "$TMP"
bash "$TMP" -q
# Firewall: 443 tcp (TLS) + udp (QUIC), best effort per tool present.
if command -v ufw >/dev/null; then ufw allow 443/tcp; ufw allow 443/udp; fi
if command -v firewall-cmd >/dev/null; then
  firewall-cmd --permanent --add-port=443/tcp; firewall-cmd --permanent --add-port=443/udp
  firewall-cmd --reload
fi
systemctl enable --now VpnHoodServer || true
systemctl status VpnHoodServer --no-pager || true
echo "Generate your access key (starts with vh:):"
echo "  sudo /opt/VpnHoodServer/vhserver gen -name Wicked -maxClient 5"
echo "Also open 443/tcp+udp in your cloud provider firewall."
