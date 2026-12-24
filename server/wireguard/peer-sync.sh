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
  // Validate the complete plan before applying any peer changes.
  for (const peer of plan.keepPeers) {
    if (!keyOk(peer.publicKey) || (peer.allowedIps && !ipOk(peer.allowedIps)))
      throw new Error("invalid keepPeers entry; refusing to change WireGuard");
  }
  for (const peer of plan.remove) {
    if (!keyOk(peer.publicKey))
      throw new Error("invalid remove entry; refusing to change WireGuard");
  }
  const run = (...args) => execFileSync(args[0], args.slice(1), { stdio: "inherit" });
  for (const peer of plan.keepPeers) {
    if (peer.allowedIps) run("wg", "set", iface, "peer", peer.publicKey, "allowed-ips", peer.allowedIps);
  }
  const active = new Set(execFileSync("wg", ["show", iface, "peers"], { encoding: "utf8" }).trim().split(/\s+/).filter(Boolean));
  for (const peer of plan.remove) {
    if (active.has(peer.publicKey)) {
      run("wg", "set", iface, "peer", peer.publicKey, "remove");
      console.log("removed revoked peer");
    }
  }
NODE
wg-quick save "$IFACE"
# Report live peer count so /directory peers is real, not a startup snapshot.
peers=$(wg show "$IFACE" peers 2>/dev/null | tr " " "\n" | grep -c . || true) # v0.8.1: wg prints all peer keys on ONE line; counting lines always gave 0/1
curl -fsS --max-time 5 -X POST "$BACKEND/admin/server-health" \
  -H "x-admin-token: $ADMIN_TOKEN" -H 'content-type: application/json' \
  -d "{\"serverId\":\"$SERVER_ID\",\"up\":true,\"loadPct\":0,\"peers\":${peers:-0}}" >/dev/null 2>&1 || true
