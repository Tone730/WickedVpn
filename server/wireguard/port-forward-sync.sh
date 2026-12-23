#!/bin/sh
# Apply authoritative port-forward rules and confirm every kernel change.
# Env: BACKEND ADMIN_TOKEN SERVER_ID IFACE WAN
set -eu
: "${BACKEND:?}" "${ADMIN_TOKEN:?}"
SERVER_ID="${SERVER_ID:-wicked-1}"
IFACE="${IFACE:-wg0}"
WAN="${WAN:-$(ip -4 route show default 2>/dev/null | awk 'NR==1 {print $5}')}"
[ -n "$WAN" ] || { echo "Could not detect WAN interface; set WAN explicitly." >&2; exit 1; }

plan=$(curl -fsS --max-time 8 -X POST "$BACKEND/admin/peer-sync" \
  -H "x-admin-token: $ADMIN_TOKEN" \
  -H 'content-type: application/json' \
  -d "{\"serverId\":\"$SERVER_ID\"}")

PLAN="$plan" IFACE="$IFACE" WAN="$WAN" python3 - <<'PY'
import ipaddress, json, os, re, subprocess

plan = json.loads(os.environ["PLAN"])
iface = os.environ["IFACE"]
wan = os.environ["WAN"]
if plan.get("ok") is not True:
    raise SystemExit("backend returned an unsuccessful peer-sync plan")
if not re.fullmatch(r"[A-Za-z0-9_.:-]{1,15}", iface) or not re.fullmatch(r"[A-Za-z0-9_.:-]{1,15}", wan):
    raise SystemExit("invalid interface name in sync environment")

keep_peers = plan.get("keepPeers", [])
remove_peers = plan.get("remove", [])
if not isinstance(keep_peers, list) or not isinstance(remove_peers, list):
    raise SystemExit("invalid peer-sync plan shape")

# Validate every item before changing WireGuard or flushing live nftables chains.
for peer in keep_peers:
    if not re.fullmatch(r"[A-Za-z0-9+/]{43}=", peer.get("publicKey", "")):
        raise SystemExit("invalid public key in keepPeers")
    allowed = peer.get("allowedIps") or ""
    if allowed:
        try:
            parsed = ipaddress.IPv4Interface(allowed)
            if parsed.network.prefixlen != 32 or str(parsed.ip) + "/32" != allowed:
                raise ValueError()
        except ValueError:
            raise SystemExit("invalid allowed IP in keepPeers")
for peer in remove_peers:
    if not re.fullmatch(r"[A-Za-z0-9+/]{43}=", peer.get("publicKey", "")):
        raise SystemExit("invalid public key in remove")

validated_forwards = []
for forward in plan.get("portForwards", []):
    try:
        tunnel_ip = str(ipaddress.IPv4Address(forward["tunnelIp"]))
        external = int(forward["externalPort"])
        internal = int(forward["internalPort"])
        protocol = forward["protocol"]
        forward_id = str(forward["id"])
    except (KeyError, TypeError, ValueError):
        raise SystemExit("invalid port-forward record")
    if not (1 <= external <= 65535 and 1 <= internal <= 65535):
        raise SystemExit("invalid port-forward port")
    if protocol not in ("tcp", "udp", "both") or not re.fullmatch(r"[A-Za-z0-9_-]{1,64}", forward_id):
        raise SystemExit("invalid port-forward protocol or id")
    protocols = ["tcp", "udp"] if protocol == "both" else [protocol]
    validated_forwards.append((tunnel_ip, external, internal, forward_id, protocols))

def run(cmd):
    subprocess.run(cmd, check=True)

def ensure_exists(cmd):
    result = subprocess.run(cmd, text=True, capture_output=True)
    if result.returncode and "File exists" not in result.stderr:
        raise subprocess.CalledProcessError(result.returncode, cmd, result.stdout, result.stderr)

for peer in keep_peers:
    if peer.get("allowedIps"):
        run(["wg", "set", iface, "peer", peer["publicKey"], "allowed-ips", peer["allowedIps"]])

active = set(subprocess.check_output(["wg", "show", iface, "peers"], text=True).split())
for peer in remove_peers:
    if peer["publicKey"] in active:
        run(["wg", "set", iface, "peer", peer["publicKey"], "remove"])

ensure_exists(["nft", "add", "table", "inet", "wicked_nat"])
ensure_exists(["nft", "add", "table", "inet", "wicked_filter"])
for table, chain, hook, priority in [
    ("wicked_nat", "prerouting", "prerouting", "-100"),
    ("wicked_filter", "forward", "forward", "0"),
]:
    definition = ("{ type nat hook prerouting priority -100; }" if table == "wicked_nat"
                  else "{ type filter hook forward priority 0; policy accept; }")
    ensure_exists(["nft", "add", "chain", "inet", table, chain, definition])
    run(["nft", "flush", "chain", "inet", table, chain])

for tunnel_ip, external, internal, forward_id, protocols in validated_forwards:
    for protocol in protocols:
        run(["nft", "add", "rule", "inet", "wicked_nat", "prerouting",
             "iifname", wan, protocol, "dport", str(external), "dnat",
             "to", f"{tunnel_ip}:{internal}", "comment", f"wicked-pf-{forward_id}"])
        run(["nft", "add", "rule", "inet", "wicked_filter", "forward",
             "oifname", iface, "ip", "daddr", tunnel_ip, protocol,
             "dport", str(internal), "ct", "state", "new,established",
             "accept", "comment", f"wicked-pf-{forward_id}"])

print("sync done: peers=%d removes=%d forwards=%d" %
      (len(keep_peers), len(remove_peers), len(validated_forwards)))
PY
wg-quick save "$IFACE"
