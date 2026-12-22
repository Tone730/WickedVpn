// v0.4.8: session guard, connection profiles, update checker.
// Honest: guard decisions are logic only — real IP/handshake come from
// live checks; unknown never counts as safe. Updates never auto-install
// (toggle OFF default in UI); downgrade is refused.
export const V048 = "0.4.8";
// --- Session guard: watch a live session for leaks/drops ---
export type GuardInput = {connected?:boolean;exitIp?:string|null;realIp?:string|null;handshakeAgeSec?:number|null;dnsInside?:boolean|null;killSwitchActive?:boolean};
export function sessionGuard(g:GuardInput={}){
 if(!g.connected) return {state:"disconnected",action:"none",alert:false,note:"Not connected — nothing to guard."};
 if(g.exitIp&&g.realIp&&g.exitIp===g.realIp) return {state:"leaking",action:g.killSwitchActive?"block":"disconnect",alert:true,note:"Exit IP equals real IP — traffic is NOT hidden. Disconnecting/blocking."};
 if(g.handshakeAgeSec!=null&&g.handshakeAgeSec>180) return {state:"stale",action:"reconnect",alert:true,note:"Handshake stale >180s — tunnel likely dead, reconnect, do not trust Connected."};
 if(g.dnsInside===false) return {state:"dns-leak",action:"warn",alert:true,note:"DNS resolving outside tunnel — ISP can see lookups."};
 if(!g.exitIp||g.handshakeAgeSec==null) return {state:"unknown",action:"check",alert:false,note:"Unproven — run IP check + handshake poll before claiming hidden."};
 return {state:"protected",action:"none",alert:false,note:"Exit IP differs, handshake fresh"+(g.dnsInside?" , DNS inside.":". DNS unproven.")};
}
export function guardIntervalSec(state:string){return state==="protected"?60:state==="unknown"?15:5;}
// --- Connection profiles (presets, all automation OFF by default) ---
export const PROFILES=[
 {id:"privacy",name:"Max privacy",method:"wireguard+tor",mtu:1280,keepalive:25,dns:"inside",killSwitch:true,autoReconnect:false,note:"Slowest, strongest. Tor over WireGuard; kill-switch opt-in still needs proof."},
 {id:"gaming",name:"Gaming",method:"wireguard",mtu:1420,keepalive:15,dns:"inside",killSwitch:false,autoReconnect:true,note:"Lowest latency server, category=gaming. No Tor (latency)."},
 {id:"streaming",name:"Streaming",method:"wireguard",mtu:1420,keepalive:25,dns:"inside",killSwitch:false,autoReconnect:true,note:"Load-headroom server, category=streaming. Label is not an unblock guarantee."},
 {id:"battery",name:"Battery saver",method:"wireguard",mtu:1400,keepalive:60,dns:"inside",killSwitch:false,autoReconnect:false,note:"Long keepalive + slow polling; handshake may look stale sooner — guard knows."},
 {id:"censored",name:"Censored network",method:"amneziawg",mtu:1280,keepalive:25,dns:"inside",killSwitch:true,autoReconnect:true,note:"Obfuscated handshake; fall back Tor bridges (snowflake/webtunnel)."},
];
export function profileById(id:string){return PROFILES.find(p=>p.id===id)??null;}
export function validateProfile(p:any){
 const errs:string[]=[];
 if(!p||typeof p!=="object") return {ok:false,errors:["not an object"]};
 if(!/^[a-z0-9-]{2,32}$/.test(String(p.id||""))) errs.push("bad id");
 if(!(p.mtu>=1280&&p.mtu<=1500)) errs.push("mtu 1280-1500");
 if(!(p.keepalive>=0&&p.keepalive<=120)) errs.push("keepalive 0-120");
 if(p.dns!=="inside") errs.push("dns must be inside tunnel");
 if(/private|secret|password|token/i.test(JSON.stringify(p))) errs.push("secrets never in profiles");
 return {ok:!errs.length,errors:errs};
}
// --- Update checker: semver, no downgrade, no silent install ---
export function parseSemver(v:string){const m=/^v?(\d+)\.(\d+)\.(\d+)$/.exec(String(v||"").trim());return m?[+m[1],+m[2],+m[3]]:null;}
export function updateDecision(current:string,latest:string,channel="stable"){
 const c=parseSemver(current),l=parseSemver(latest);
 if(!c||!l) return {action:"unknown",note:"Bad version string — do not update blind."};
 const cmp=l[0]-c[0]||l[1]-c[1]||l[2]-c[2];
 if(cmp<0) return {action:"refuse-downgrade",note:"Latest is older — rollback refused (downgrade attacks)."};
 if(cmp===0) return {action:"up-to-date",note:"On latest "+channel+"."};
 const major=l[0]>c[0];
 return {action:"offer",note:(major?"Major update — read changelog, back up config first.":"Update available.")+" Never auto-installs; John/user taps install. Verify signature/hash when signing lands."};
}
// --- Config export redaction (share diagnostics safely) ---
export function redactConfig(text:string){
 return String(text||"")
  .replace(/(PrivateKey|PresharedKey|Password|token|secret)\s*=\s*\S+/gi,"$1 = [redacted]")
  .replace(/\b\d{16}\b/g,"[account-redacted]")
  .replace(/ss:\/\/[^\s]+/g,"ss://[redacted]");
}
const S:Record<string,[string,string]>={title:["Session guard, profiles, updates (v0.4.8)","Guardia de sesión, perfiles, actualizaciones (v0.4.8)"]};
export const t048=(lang:string,k:string)=>S[k]?.[lang==="es"?1:0]??k;
