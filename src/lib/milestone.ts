// v0.5.0 milestone: self-test, settings backup, release ledger.
// Honest: self-test reports only measured checks; backup strips secrets.
export const V050="0.5.1";
export function selfTest(c:any={}){
 const checks=[
  {id:"render",ok:!!c.rendered,label:"App rendered"},
  {id:"service",ok:!!c.serviceUp,label:"Local service responding"},
  {id:"handshake",ok:!!c.handshake,label:"Tunnel handshake verified"},
  {id:"ip-moved",ok:!!c.ipMoved,label:"Exit IP differs from real IP"},
  {id:"dns-inside",ok:!!c.dnsInside,label:"DNS inside tunnel"},
  {id:"kill-switch",ok:!!c.killSwitchProven,label:"Kill switch proven (proof harness)"},
  {id:"backend",ok:!!c.backendUp,label:"Backend reachable"},
  {id:"real-server",ok:!!c.realServer,label:"Real (non-sample) server available"}];
 const passed=checks.filter(x=>x.ok).length;
 return {checks,passed,total:checks.length,
  verdict:passed===checks.length?"FULLY PROVEN":passed>=4?"PARTIALLY PROVEN":"NOT PROVEN YET",
  note:"Unknown/unmeasured checks count as not passed — never fake-green."};}
const SECRET=/private|password|token|secret|account|key/i;
export function exportSettings(settings:any={}){
 const clean:any={};
 for(const [k,v] of Object.entries(settings||{})){
  if(SECRET.test(k)) continue;
  if(typeof v==="string"&&(/\d{16}/.test(v)||v.includes("PRIVATE KEY"))) continue;
  clean[k]=v;}
 return {app:"wicked-vpn",version:V050,exportedAtDay:new Date().toISOString().slice(0,10),settings:clean,
  note:"Secrets/account numbers stripped. Import on your other device."};}
export function importSettings(data:any){
 if(!data||data.app!=="wicked-vpn"||typeof data.settings!=="object")
  return {ok:false,error:"Not a Wicked VPN settings backup."};
 const clean:any={};
 for(const [k,v] of Object.entries(data.settings)){ if(!SECRET.test(k)) clean[k]=v; }
 return {ok:true,settings:clean,note:"Review settings after import; automation toggles stay as exported (OFF unless you turned them on)."};}
export const RELEASE_LEDGER=[{v:"0.8.10",what:"TCP 443/LAN validator fix: v0.8.9 TCP test on John PC rejected the app own split-AllowedIPs rewrite (validator required literal ::/0 that v0.8.8 removed to avoid WFP block); validator now measures union coverage in C# + TS, accepting 0.0.0.0/1+128.0.0.0/1, ::/1+8000::/1 and near-full bypass sets, overlaps cannot fake coverage. TCP mode still needs PC proof"},{v:"0.8.9",what:"In-app auto-update like WickedKlipz: checks GitHub Releases on open (Settings toggle ON by default), banner when a newer version is out, download/install click-only with Later dismissal, always straight to latest, tunnel disconnects before install. Needs first published GitHub Release before any update can be offered; update proof needs installed older version updating in-app"},{v:"0.8.8",what:"TCP 443 mode fix: rewritten config no longer keeps AllowedIPs ::/0 (WireGuard for Windows block-untunneled WFP rules allowed only endpoint 127.0.0.1 out and blocked wstunnel TCP to the server, handshake timeout on John PC); IPv6 split ::/1+8000::/1, relay fail-loud startup with log tail in the exact error, proxy env stripped, system DNS resolver. Server wstunnel flag -r fix + deploy relay proof included. TCP mode still needs PC proof"},{v:"0.8.7",what:"Auto-connect + real-IP privacy: Start with Windows and Auto-connect on app start are separate plain toggles OFF by default (auto-connect once, main Wicked server only, needs one manual CONNECT first, manual DISCONNECT suppresses it for the session, no retry loop); Start minimized toggle; real IP and real location hidden by default everywhere (map label, before/after rows, IP checkers) with click-to-reveal and auto re-hide, exit IP stays visible with copy button; reconnect on network return (opt-in), connected timer. CONNECT/DISCONNECT path untouched"},{v:"0.8.5",what:"CONNECT WORKED on John PC (handshake/protected/IP moved Philadelphia after IONOS UDP 51820 rule). Disconnect fix: sheet button was always Connect automatically and re-provisioned over the live tunnel (keeps connecting), main DISCONNECT hid while sheet open; now DISCONNECT everywhere while connected, Close only closes, manual stop blocks auto-reconnect. IP proof fix: before-IP captured after connect overwrote real IP with exit and showed false red home-server error; before-IP only valid while disconnected, exit never labeled real"},{v:"0.8.4",what:"Handshake root cause named: IONOS hardware firewall allows only TCP 22/80/443/8443/8447 by default, UDP 51820 was never opened in the panel so CONNECT handshakes timed out while HTTPS provisioning worked; error/recovery text now names the cloud-firewall UDP rule, update-server opens WG UDP in host ufw and warns, directory peers no longer overwritten by backend record count"},{v:"0.8.3",what:"Build #67 npm ci fix: version-bump sed had corrupted @xmldom/xmldom 0.8.15 to nonexistent 0.8.25 in package-lock (404 on clean CI); restored true lock versions (xmldom 0.8.15, pe-library 0.4.1) + lockfile regression test. Includes Build #66 compile fix (semicolon was inside a C# comment) + pre-install audit batch: exact adapter proof (Mullvad NIC no longer satisfies wait), diagnostics reach UI (4000 chars, detail on all paths), restart-proof status/disconnect, coherent timeouts, account-race + vault-after-accept, gateway pin only for kill switch, home-server self-heal, installer uninstall removes tunnels/config, lockout no longer punishes legit retries"},{v:"0.8.0",what:"Adapter root-cause fix: tunnel config file stays while tunnel installed (service reads it from disk at start; deleting it raced startup), explicit tunnel-service start + state/exit-code diagnostics, wg/adapter-name detection, sanitized WireGuard log tail, wintun.dll always refreshed"},{v:"0.7.9",what:"Exact connect error no longer erased when sheet opens (shown in card + sheet), IPv6 ULA address added client-side for ::/0 configs, tunnel-service-died + wg.exe-missing diagnostics, peer-sync reports live peer count"},{v:"0.7.8",what:"Connect-blocker audit: installer stops running services before upgrade overwrite, pipe ACL uses desktop user not UAC admin, saved account always re-provisions fresh, empty wintun.dll guard, real WAN interface (ens6) in directory/NAT, longer disconnect timeouts"},{v:"0.7.7",what:"Tunnel adapter fix: wintun.dll copied beside wireguard.exe (engine + installer), 30s adapter wait with exact diagnostics, no account-number text"},{v:"0.7.6",what:"CONNECT hero first, premium dark dotted map below (no cartoon continents), exact sanitized connect errors, stale tunnel self-heal, longer provision timeouts"},{v:"0.7.5",what:"Round6 final polish: site/admin/mobile premium glass, honest launch checklist, installer cleanup, every-flow audit"},{v:"0.7.4",what:"Round5: interactive glass VFX, map arc/pulse + smooth zoom, connect sequence, Wicked/Ocean/Violet themes, motion toggle, a11y + performance"},{v:"0.7.3",what:"Round4: real locations picker, favorites/recents, auto-connect toggle OFF, notifications, DNS/IPv6 leak check, split polish, admin sales"},
 {v:"0.7.2",what:"Hour round 3 speeds: live up/down from WireGuard counters, ping/jitter, handshake age, server load, full down+up+ping test, speed history, gaming verdict"},
 {v:"0.7.1",what:"Hour round 2: glass premium UI+VFX, real speed test, update check, kill-switch proof, in-app account, admin wired, installer cleanup"},
 {v:"0.7.0",what:"DEEP REMAKE: Mullvad-style simple shell, map first, CONNECT automatic to real Wicked server (account remembered, no choices), extras buried in Advanced, kill-switch opt-in wired through connect, sample locations out of simple mode"},
 {v:"0.6.2",what:"Auto-provision from Wicked server (no config file), peer-sync add fix, crash guards, visible errors"},
 {v:"0.6.1",what:"Simple Connect audit fixes: consent, honest success, simple disconnect, UAC quoting, large-config save, IP retry, stale-kind, vault hardening"},
 {v:"0.5.9",what:"SIMPLE CONNECT: big CONNECT auto-connects saved tunnel or opens 3-choice sheet (home server one-click UAC, import config, Tor/WARP); Simple mode default, advanced hidden"},
 {v:"0.5.8",what:"SERVER SETUP every way: home Windows WG+VpnHood one-click, Oracle/VPS/proxy/Replit routes, VpnHood audit, real proof (ss/Xray/backend PASS)"},
 {v:"0.5.7",what:"System proxy save/restore, split-tunnel staging, multi-hop chains, profiles, schedule OFF, own-proxy server pack"},
 {v:"0.5.6",what:"More connections wired: wstunnel/chisel/DNSCrypt bundled, TUIC sing-box export, Hysteria port hopping, failover OFF, measured tools"},
 {v:"0.5.5",what:"Proxy engines wired: Shadowsocks/Xray/Hysteria2 start in-app (SOCKS5), methods matrix test-enforced vs IPC"},
 {v:"0.5.4",what:"Photo audit: official-app detection for 14 apps, tunnel health IP-move verdict, gaming probe stats"},
 {v:"0.5.3",what:"52 free tunnels in 4 groups, 64 provider pins on real offline map, own-locations + gaming, VpnHood credited"},
 {v:"0.5.2",what:"Connect never dead: free-tunnel chooser (Proton/hide.me import, home, Tor)"},
 {v:"0.5.1",what:"Completeness audit, stale-copy removal, launch-on-startup wired, backup fix"},
 {v:"0.5.0",what:"Milestone: self-test, settings backup, release ledger"},
 {v:"0.4.9",what:"Quick connect, search, quota, history"},
 {v:"0.4.6",what:"Kill-switch opt-in, diagnostics, benchmark, provisioning"},
 {v:"0.4.1",what:"Mullvad-style no-data legal/security pack"},
 {v:"0.4.0",what:"Bundled Tor + WARP detection"},
 {v:"0.3.5",what:"Real assigned-server tunnel + port forwarding"},
 {v:"0.3.3",what:"Logo everywhere"},
 {v:"0.2.5",what:"Own/home WireGuard tunnel ungated, handshake-verified"}];
export const STILL_NEEDED=[
 "EXE install + connect + IP-pin proof on John's PC",
 "One-time server update script run on the live IONOS server",
 "Kill-switch proof harness PASS + Mullvad benchmark before cancelling $5/mo",
 "Stripe/PayPal + test purchase, lawyer review, code signing, independent audit",
 "Own domain + support channel before public launch"];
const S:Record<string,[string,string]>={title:["Milestone: self-test, backup, ledger","Hito: autoprueba, respaldo, registro"]};
export const t050=(lang:string,k:string)=>S[k]?.[lang==="es"?1:0]??k;
