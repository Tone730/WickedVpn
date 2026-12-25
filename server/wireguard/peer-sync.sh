#!/bin/sh
# Systemd timer worker: apply the backend's authoritative keep/remove plan.
# Only public keys are sent by the backend; client private keys never leave devices.
set -eu
: "${BACKEND:?}" "${ADMIN_TOKEN:?}"
SERVER_ID="${SERVER_ID:-wicked-1}"
IFACE="${IFACE:-wg0}"

plan=$(curl -fsS --max-time 8 -X POST "$BACKEND/admin/peer-sync" \
  -H "x-admin-token: $ADMIN_TOKEN" \
  -H 'content-type: application/json' \
  -d "{\"serverId\":\"$SERVER_ID\"}")

PLAN="$plan" IFACE="$IFACE" node <<'NODE'
const { execFileSync } = require("node:child_process");
const plan = JSON.parse(process.env.PLAN);
  if (plan.ok !== true) throw new Error("backend returned an unsuccessful peer-sync plan");
  if (!Array.isArray(plan.keepPeers) || !Array.isArray(plan.remove))
    throw new Error("backend peer-sync plan has an invalid shape");
  const iface = process.env.IFACE;
  if (!/^[A-Za-z0-9_.:-]{1,15}$/.test(iface))
    throw new Error("invalid WireGuard interface name");
  const keyOk = key => typeof key === "string" && /^[A-Za-z0-9+/]{43}=$/.test(key);
  const ipOk = value => {
    const match = /^10\.8\.0\.(\d{1,3})\/32$/.exec(value || "");
    const host = match ? Number(match[1]) : 0;
    return host >= 2 && host <= 254;
  };
  // v0.8.6 multi-user: skip+log invalid entries instead of aborting the
  // whole sync — one bad peer record must never block every other user
  // (friend's handshake timed out while the owner already worked).
  const keepPeers = plan.keepPeers.filter(peer => {
    const ok = keyOk(peer.publicKey) && (!peer.allowedIps || ipOk(peer.allowedIps));
    if (!ok) console.error("skipping invalid keepPeers entry");
    return ok;
  });
  const removePeers = plan.remove.filter(peer => keyOk(peer.publicKey));
  const run = (...args) => execFileSync(args[0], args.slice(1), { stdio: "inherit" });
  for (const peer of keepPeers) {
    if (peer.allowedIps) run("wg", "set", iface, "peer", peer.publicKey, "allowed-ips", peer.allowedIps);
  }
  const active = new Set(execFileSync("wg", ["show", iface, "peers"], { encoding: "utf8" }).trim().split(/\s+/).filter(Boolean));
  const keepKeys = new Set(keepPeers.map(p => p.publicKey));
  for (const peer of removePeers) {
    if (active.has(peer.publicKey) && !keepKeys.has(peer.publicKey)) {
      run("wg", "set", iface, "peer", peer.publicKey, "remove");
      console.log("removed revoked peer");
    }
  }
  // Prune stale wg peers the backend no longer lists (replaced keys from
  // re-provisioning). Guarded: never prune on an empty keep list, so a
  // backend hiccup cannot wipe every live tunnel.
  if (keepPeers.length > 0) {
    for (const key of active) {
      if (!keepKeys.has(key)) {
        run("wg", "set", iface, "peer", key, "remove");
        console.log("pruned stale peer not in backend plan");
      }
    }
  }
NODE
wg-quick save "$IFACE"
# Report live peer count so /directory peers is real, not a startup snapshot.
peers=$(wg show "$IFACE" peers 2>/dev/null | tr " " "\n" | grep -c . || true) # v0.8.5: wg prints all peer keys on ONE line; counting lines always gave 0/1
curl -fsS --max-time 5 -X POST "$BACKEND/admin/server-health" \
  -H "x-admin-token: $ADMIN_TOKEN" -H 'content-type: application/json' \
  -d "{\"serverId\":\"$SERVER_ID\",\"up\":true,\"loadPct\":0,\"peers\":${peers:-0}}" >/dev/null 2>&1 || true
