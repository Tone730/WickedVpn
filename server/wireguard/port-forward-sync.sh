#!/bin/sh
# Run on the VPN server (cron every minute, root): apply peer adds/removes
# AND port-forward NAT rules from the backend. This is what makes assigned
# configs + port forwards real. Env: BACKEND ADMIN_TOKEN SERVER_ID IFACE WAN
set -eu
: "${BACKEND:?}" "${ADMIN_TOKEN:?}"; SERVER_ID="${SERVER_ID:-default}"; IFACE="${IFACE:-wg0}"
# Respect an explicit WAN; otherwise detect the default IPv4 egress interface.
WAN="${WAN:-$(ip -4 route show default 2>/dev/null | awk 'NR==1 {print $5}')}"
[ -n "$WAN" ] || { echo "Could not detect WAN interface; set WAN explicitly." >&2; exit 1; }
plan=$(curl -fsS -X POST "$BACKEND/admin/peer-sync" -H "x-admin-token: $ADMIN_TOKEN" \
  -H 'content-type: application/json' -d "{\"serverId\":\"$SERVER_ID\"}")
PLAN="$plan" IFACE="$IFACE" WAN="$WAN" python3 - <<'PY'
import ipaddress, json, os, re, subprocess
plan = json.loads(os.environ["PLAN"]); iface = os.environ["IFACE"]; wan = os.environ["WAN"]
if plan.get("ok") is not True:
    raise SystemExit("backend returned an unsuccessful peer-sync plan")
if not re.fullmatch(r"[A-Za-z0-9_.:-]{1,15}", iface) or not re.fullmatch(r"[A-Za-z0-9_.:-]{1,15}", wan):
    raise SystemExit("invalid interface name in sync environment")

# Validate the complete plan before touching WireGuard or nftables.
keep_peers = plan.get("keepPeers", [])
remove_peers = plan.get("remove", [])
for peer in keep_peers:
    if not re.fullmatch(r"[A-Za-z0-9+/]{43}=", peer.get("publicKey", "")):
        raise SystemExit("invalid public key in keepPeers; refusing to sync")
    allowed = peer.get("allowedIps") or ""
    if allowed:
        try:
            parsed = ipaddress.IPv4Interface(allowed)
            if parsed.network.prefixlen != 32 or str(parsed.ip) + "/32" != allowed:
                raise ValueError("expected a canonical IPv4 /32")
        except ValueError:
            raise SystemExit("invalid allowed IP in keepPeers; refusing to sync")
for peer in remove_peers:
    if not re.fullmatch(r"[A-Za-z0-9+/]{43}=", peer.get("publicKey", "")):
        raise SystemExit("invalid public key in remove; refusing to sync")
validated_forwards = []
for forward in plan.get("portForwards", []):
    try:
        ip = str(ipaddress.IPv4Address(forward["tunnelIp"]))
        external = int(forward["externalPort"])
        internal = int(forward["internalPort"])
        protocol = forward["protocol"]
        forward_id = str(forward["id"])
    except (KeyError, TypeError, ValueError):
        raise SystemExit("invalid port-forward record; refusing to sync")
    if not (1 <= external <= 65535 and 1 <= internal <= 65535):
        raise SystemExit("invalid port-forward port; refusing to sync")
    if protocol not in ("tcp", "udp", "both") or not re.fullmatch(r"[A-Za-z0-9_-]{1,64}", forward_id):
        raise SystemExit("invalid port-forward protocol or id; refusing to sync")
    protocols = ["tcp", "udp"] if protocol == "both" else [protocol]
    validated_forwards.append((ip, external, internal, forward_id, protocols))

def run(cmd): 
    print("+", " ".join(cmd))
    subprocess.run(cmd, check=True)

def ensure_exists(cmd):
    result = subprocess.run(cmd, text=True, capture_output=True)
    if result.returncode and "File exists" not in result.stderr:
        raise subprocess.CalledProcessError(result.returncode, cmd, result.stdout, result.stderr)

# Add/refresh assigned peers (allowed-ips = their tunnel /32).
# Fail closed on malformed data or a failed WireGuard update.
for p in keep_peers:
    key = p["publicKey"]
    allowed = p.get("allowedIps") or ""
    if allowed:
        run(["wg", "set", iface, "peer", key, "allowed-ips", allowed])

# Remove denied/revoked peers. A missing peer is already in the desired state.
active = set(subprocess.check_output(["wg", "show", iface, "peers"], text=True).split())
for r in remove_peers:
    key = r["publicKey"]
    if key in active:
        run(["wg", "set", iface, "peer", key, "remove"])
# Port forwards: rebuild our nft tables from the authoritative list.
# (Tables are ours alone; user traffic rules live elsewhere.)
ensure_exists(["nft", "add", "table", "inet", "wicked_nat"])
ensure_exists(["nft", "add", "table", "inet", "wicked_filter"])
for table, chain, hook, prio in [("wicked_nat","prerouting","prerouting","-100"),
                                 ("wicked_filter","forward","forward","0")]:
    ensure_exists(["nft","add","chain","inet",table,chain,
                   "{ type nat hook %s priority %s; }"%(hook,prio) if table=="wicked_nat"
                   else "{ type filter hook forward priority 0; policy accept; }"])
    run(["nft","flush","chain","inet",table,chain])
for tunnel_ip, external, internal, forward_id, protos in validated_forwards:
    for proto in protos:
        run(["nft","add","rule","inet","wicked_nat","prerouting","iifname",wan,proto,
             "dport",str(external),"dnat","to","%s:%s"%(tunnel_ip,internal),
             "comment","wicked-pf-%s"%forward_id])
        run(["nft","add","rule","inet","wicked_filter","forward","oifname",iface,"ip","daddr",
             tunnel_ip,proto,"dport",str(internal),"ct","state","new,established",
             "accept","comment","wicked-pf-%s"%forward_id])
print("sync done: peers=%d removes=%d forwards=%d" % (
    len(keep_peers), len(remove_peers), len(validated_forwards)))
PY
wg-quick save "$IFACE"
