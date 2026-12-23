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
def run(cmd): 
    print("+", " ".join(cmd))
    subprocess.run(cmd, check=True)

def ensure_exists(cmd):
    result = subprocess.run(cmd, text=True, capture_output=True)
    if result.returncode and "File exists" not in result.stderr:
        raise subprocess.CalledProcessError(result.returncode, cmd, result.stdout, result.stderr)

# Add/refresh assigned peers (allowed-ips = their tunnel /32).
# Fail closed on malformed data or a failed WireGuard update.
for p in plan.get("keepPeers", []):
    key = p.get("publicKey", "")
    allowed = p.get("allowedIps") or ""
    if not re.fullmatch(r"[A-Za-z0-9+/]{43}=", key):
        raise SystemExit("invalid public key in keepPeers; refusing to sync")
    if allowed:
        try:
            parsed = ipaddress.IPv4Interface(allowed)
            if parsed.network.prefixlen != 32 or str(parsed.ip) + "/32" != allowed:
                raise ValueError("expected a canonical IPv4 /32")
        except ValueError:
            raise SystemExit("invalid allowed IP in keepPeers; refusing to sync")
    if allowed:
        run(["wg", "set", iface, "peer", key, "allowed-ips", allowed])

# Remove denied/revoked peers. A missing peer is already in the desired state.
active = set(subprocess.check_output(["wg", "show", iface, "peers"], text=True).split())
for r in plan.get("remove", []):
    key = r.get("publicKey", "")
    if not re.fullmatch(r"[A-Za-z0-9+/]{43}=", key):
        raise SystemExit("invalid public key in remove; refusing to sync")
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
for f in plan.get("portForwards", []):
    # Validate structured fields before building any command.
    assert re.fullmatch(r"\d+\.\d+\.\d+\.\d+", f["tunnelIp"])
    assert 1 <= int(f["externalPort"]) <= 65535 and 1 <= int(f["internalPort"]) <= 65535
    protos = ["tcp","udp"] if f["protocol"]=="both" else [f["protocol"]]
    for proto in protos:
        assert proto in ("tcp","udp")
        run(["nft","add","rule","inet","wicked_nat","prerouting","iifname",wan,proto,
             "dport",str(f["externalPort"]),"dnat","to","%s:%s"%(f["tunnelIp"],f["internalPort"]),
             "comment","wicked-pf-%s"%f["id"]])
        run(["nft","add","rule","inet","wicked_filter","forward","oifname",iface,"ip","daddr",
             f["tunnelIp"],proto,"dport",str(f["internalPort"]),"ct","state","new,established",
             "accept","comment","wicked-pf-%s"%f["id"]])
print("sync done: peers=%d removes=%d forwards=%d" % (
    len(plan.get("keepPeers",[])), len(plan.get("remove",[])), len(plan.get("portForwards",[]))))
PY
wg-quick save "$IFACE"
