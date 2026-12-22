// v0.4.9: missing everyday pieces — quick connect, server search,
// quota warnings, privacy-safe local history, tray actions.
// Honest: sample locations are never quick-picked as real; history
// stores no IPs/account numbers; automation stays OFF by default.
export const V049="0.4.9";
export type Loc={id:string;city?:string;country?:string;latencyMs?:number|null;loadPct?:number|null;sample?:boolean;down?:boolean;favorite?:boolean;lastUsedAt?:number|null;categories?:string[]};
export function quickConnect(locs:Loc[]=[],now=Date.now()){
 const real=locs.filter(l=>l&&!l.sample&&!l.down);
 if(!real.length) return {pick:null,note:"No real server available — sample locations are never faked as a connection. Import a free config, start home server, or add a real server in Admin."};
 const score=(l:Loc)=>{let s=100;
  if(l.latencyMs!=null) s-=Math.min(50,l.latencyMs/4); else s-=25;
  if(l.loadPct!=null) s-=Math.min(30,l.loadPct/3);
  if(l.favorite) s+=20;
  if(l.lastUsedAt&&now-l.lastUsedAt<86400000) s+=10;
  return s;};
 const pick=[...real].sort((a,b)=>score(b)-score(a))[0];
 return {pick,score:Math.round(score(pick)),note:"Best real server by latency + load + favorite/recent. Handshake + IP check still prove it."};}
export function searchServers(locs:Loc[]=[],q="",opts:{category?:string;sort?:string;onlyReal?:boolean}={}){
 const needle=String(q||"").trim().toLowerCase();
 let out=locs.filter(l=>l&&(!opts.onlyReal||!l.sample)&&(!opts.category||(l.categories||[]).includes(opts.category))
  &&(!needle||`${l.city||""} ${l.country||""} ${l.id}`.toLowerCase().includes(needle)));
 const by:Record<string,(a:Loc,b:Loc)=>number>={latency:(a,b)=>(a.latencyMs??9999)-(b.latencyMs??9999),
  load:(a,b)=>(a.loadPct??101)-(b.loadPct??101),name:(a,b)=>`${a.city}`.localeCompare(`${b.city}`),
  recent:(a,b)=>(b.lastUsedAt||0)-(a.lastUsedAt||0)};
 return out.sort(by[opts.sort||"latency"]||by.latency);}
export function quotaWarning(usedBytes=0,limitBytes:number|null=null){
 if(!limitBytes||limitBytes<=0) return {level:"unlimited",pct:null,note:"No data limit on this plan (or unreported usage — only reported usage counts)."};
 const pct=Math.min(100,Math.round(usedBytes/limitBytes*100));
 if(pct>=100) return {level:"exceeded",pct,note:"Data limit reached — peers/tokens are removed by backend until reset/upgrade."};
 if(pct>=90) return {level:"critical",pct,note:"90%+ of data used — upgrade or wait for reset."};
 if(pct>=75) return {level:"warn",pct,note:"75%+ of data used."};
 return {level:"ok",pct,note:pct+"% of data used."};}
export type Hist={at:number;locationId:string;method:string;result:string;durationSec?:number};
export function addHistory(hist:Hist[]=[],entry:any,now=Date.now()){
 // Privacy: strip anything IP/account/secret-shaped; keep only coarse facts.
 const clean:Hist={at:now,locationId:String(entry?.locationId||"unknown").slice(0,64),
  method:String(entry?.method||"wireguard").slice(0,32),result:["connected","failed","disconnected"].includes(entry?.result)?entry.result:"failed",
  durationSec:Math.max(0,Math.min(86400,Number(entry?.durationSec)||0))};
 if(/\d+\.\d+\.\d+\.\d+|\d{16}/.test(clean.locationId)) clean.locationId="redacted";
 return [clean,...hist].slice(0,50);} // local only, capped, clearable
export function trayActions(connected=false){
 return connected?[{id:"disconnect",label:"Disconnect"},{id:"check-ip",label:"Check my IP"},{id:"open",label:"Open Wicked VPN"}]
  :[{id:"quick-connect",label:"Quick connect"},{id:"check-ip",label:"Check my IP"},{id:"open",label:"Open Wicked VPN"}];}
export function formatDuration(sec=0){sec=Math.max(0,Math.floor(sec));
 const h=Math.floor(sec/3600),m=Math.floor(sec%3600/60),s=sec%60;
 return h?`${h}h ${m}m`:m?`${m}m ${s}s`:`${s}s`;}
export function formatBytes(b=0){if(b<1024)return b+" B";const u=["KB","MB","GB","TB"];let i=-1;do{b/=1024;i++;}while(b>=1024&&i<3);return b.toFixed(b>=100?0:1)+" "+u[i];}
const S:Record<string,[string,string]>={title:["Quick connect, search, quota, history (v0.4.9)","Conexión rápida, búsqueda, cuota, historial (v0.4.9)"]};
export const t049=(lang:string,k:string)=>S[k]?.[lang==="es"?1:0]??k;
