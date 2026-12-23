#!/bin/sh
# Run on the WireGuard server (systemd timer every 10s): ask the backend who
# may stay, ADD provisioned peers (auto-provisioning), REMOVE revoked ones.
# This is what makes CONNECT auto-provision and admin deny actually kill the
# tunnel. Env: BACKEND ADMIN_TOKEN SERVER_ID IFACE
# v0.6.2 fix: the old grep extracted EVERY publicKey in the JSON (including
# keepPeers) and removed them all, and never added anyone — provisioning
# could never apply. Parse JSON properly with node (backend dependency).
set -eu
: "${BACKEND:?}" "${ADMIN_TOKEN:?}"; SERVER_ID="${SERVER_ID:-wicked-1}"; IFACE="${IFACE:-wg0}"
plan=$(curl -fsS -X POST "$BACKEND/admin/peer-sync" -H "x-admin-token: $ADMIN_TOKEN" \
  -H 'content-type: application/json' -d "{\"serverId\":\"$SERVER_ID\"}")
printf '%s' "$plan" | IFACE="$IFACE" node -e '
let raw="";process.stdin.on("data",c=>raw+=c).on("end",()=>{
  const plan=JSON.parse(raw); const iface=process.env.IFACE;
  const {execFileSync}=require("node:child_process");
  const wg=(...a)=>{try{execFileSync("wg",a,{stdio:"inherit"})}catch(e){console.error("wg failed");}};
  const keyOk=k=>/^[A-Za-z0-9+/]{43}=$/.test(k||"");
  for(const p of plan.keepPeers||[]){
    if(!keyOk(p.publicKey)||!/^10\.8\.0\.\d{1,3}\/32$/.test(p.allowedIps||"")) continue;
    wg("set",iface,"peer",p.publicKey,"allowed-ips",p.allowedIps);
  }
  for(const r of plan.remove||[]){
    if(!keyOk(r.publicKey)) continue;
    wg("set",iface,"peer",r.publicKey,"remove");
    console.log("removed peer",r.publicKey,r.reason||"");
  }
});'
wg-quick save "$IFACE" >/dev/null 2>&1 || true
