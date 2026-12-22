// v0.3.8: backup alternatives + better connections.
// Ranked fallback chain (auto-switch OFF by default), connection-quality
// scoring, extra free/self-host backup routes, multi-WAN ranking, and
// DNS-over-HTTPS fallback. Honest rules: third-party free = own use only,
// never sellable; a backup only counts when its handshake/IP check proves it.
export interface QualitySample {
  latencyMs: number | null; jitterMs: number | null; lossPct: number | null;
  handshakeAgeSec: number | null; throughputMbps: number | null; loadPct: number | null;
}
export interface QualityScore { score: number; grade: "excellent"|"good"|"fair"|"poor"|"unknown"; reasons: string[]; }
const clamp=(n:number,a=0,b=100)=>Math.max(a,Math.min(b,n));
export function scoreConnection(s: QualitySample): QualityScore {
  const parts: {w:number;v:number;label:string}[] = [];
  if (s.latencyMs!=null) parts.push({w:30,v:clamp(100-Math.max(0,s.latencyMs-20)/2.8),label:`latency ${s.latencyMs}ms`});
  if (s.jitterMs!=null) parts.push({w:15,v:clamp(100-s.jitterMs*3),label:`jitter ${s.jitterMs}ms`});
  if (s.lossPct!=null) parts.push({w:20,v:clamp(100-s.lossPct*12),label:`loss ${s.lossPct}%`});
  if (s.handshakeAgeSec!=null) parts.push({w:15,v:s.handshakeAgeSec<=180?100:0,label:`handshake ${s.handshakeAgeSec}s old`});
  if (s.throughputMbps!=null) parts.push({w:10,v:clamp(s.throughputMbps),label:`${s.throughputMbps} Mbps`});
  if (s.loadPct!=null) parts.push({w:10,v:clamp(100-s.loadPct),label:`server load ${s.loadPct}%`});
  if (!parts.length) return {score:0,grade:"unknown",reasons:["no measurements yet — score is not faked"]};
  const score=Math.round(parts.reduce((a,p)=>a+p.w*p.v,0)/parts.reduce((a,p)=>a+p.w,0));
  const grade=score>=85?"excellent":score>=65?"good":score>=40?"fair":"poor";
  return {score,grade,reasons:parts.map(p=>p.label)};
}
export interface BackupCandidate {
  id:string; name:string; method:string; priority:number; // lower = earlier
  quality:QualitySample; enabled:boolean; lastFailureAt:number|null; failures:number;
  sellable:boolean; note:string;
}
export interface FallbackSettings { autoSwitch:boolean; minScore:number; cooldownSec:number; maxSwitchesPerHour:number; }
export const DEFAULT_FALLBACK: FallbackSettings = {autoSwitch:false,minScore:40,cooldownSec:120,maxSwitchesPerHour:6};
export function rankBackups(list:BackupCandidate[], now=Date.now()): (BackupCandidate&{qualityScore:QualityScore;coolingDown:boolean})[] {
  return list.filter(c=>c.enabled).map(c=>({...c,qualityScore:scoreConnection(c.quality),
    coolingDown:c.lastFailureAt!=null && now-c.lastFailureAt < Math.min(900,60*Math.pow(2,Math.min(c.failures,4)))*1000}))
    .sort((a,b)=> Number(a.coolingDown)-Number(b.coolingDown)
      || b.qualityScore.score-a.qualityScore.score || a.priority-b.priority);
}
export interface SwitchDecision { action:"stay"|"switch"|"none"; toId:string|null; reason:string; }
export function decideFallback(currentId:string, list:BackupCandidate[], settings:FallbackSettings,
  switchesLastHour:number, lastSwitchAt:number|null, now=Date.now()): SwitchDecision {
  const ranked=rankBackups(list,now); const cur=ranked.find(c=>c.id===currentId);
  if (!cur) return {action:"none",toId:null,reason:"current connection not in backup chain"};
  const curScore=cur.qualityScore.score;
  const healthy = curScore>=settings.minScore && !cur.coolingDown;
  if (healthy) return {action:"stay",toId:null,reason:`current score ${curScore} is healthy`};
  if (!settings.autoSwitch) return {action:"none",toId:null,reason:"auto-switch is OFF (default) — backup ready, tap to switch manually"};
  if (switchesLastHour>=settings.maxSwitchesPerHour) return {action:"none",toId:null,reason:"switch limit reached — anti-flap protection"};
  if (lastSwitchAt!=null && now-lastSwitchAt<settings.cooldownSec*1000) return {action:"none",toId:null,reason:"cooldown between switches"};
  const next=ranked.find(c=>c.id!==currentId && !c.coolingDown && c.qualityScore.score>=settings.minScore);
  if (!next) return {action:"none",toId:null,reason:"no healthy backup available — staying put, never fake-connected"};
  return {action:"switch",toId:next.id,reason:`current score ${curScore} below ${settings.minScore}; switching to ${next.name} (${next.qualityScore.score})`};
}
// Extra backup routes beyond v0.3.7 catalog. sellable=false for all third-party.
export interface BackupRoute { id:string; name:string; kind:string; cost:string; tunnelsToday:boolean;
  sellable:boolean; how:string; limits:string; url:string; }
export const BACKUP_ROUTES: BackupRoute[] = [
  {id:"riseup",name:"RiseupVPN (official app)",kind:"free-provider",cost:"$0, no account",tunnelsToday:false,sellable:false,
   how:"Install Riseup's official app yourself; donation-funded, no registration.",limits:"Own app only (no WireGuard config export); few locations; not for streaming/P2P; never resell.",url:"https://riseup.net/en/vpn"},
  {id:"calyx",name:"Calyx VPN (official app)",kind:"free-provider",cost:"$0, no account",tunnelsToday:false,sellable:false,
   how:"Install Calyx Institute's official app; Bitmask-based, donation-funded.",limits:"Own app only; limited locations; never resell.",url:"https://calyxinstitute.org/projects/calyx-vpn"},
  {id:"hide-me-free",name:"hide.me Free (config import)",kind:"free-provider-import",cost:"$0",tunnelsToday:true,sellable:false,
   how:"hide.me member area → WireGuard configurator → download .conf → import here.",limits:"Free locations/data limits apply; generated key expires — regenerate per their rules; own account only.",url:"https://hide.me/en/"},
  {id:"privado-free",name:"PrivadoVPN Free (official app)",kind:"free-provider",cost:"$0, data-capped",tunnelsToday:false,sellable:false,
   how:"Use Privado's official free app as a backup.",limits:"WireGuard config generator is Premium-only, so Wicked cannot import free configs; 1 connection; never resell.",url:"https://privadovpn.com/"},
  {id:"tunnelbear-free",name:"TunnelBear Free (official app)",kind:"free-provider",cost:"$0, data-capped",tunnelsToday:false,sellable:false,
   how:"Official app backup for light browsing.",limits:"Small monthly data cap; no config export; never resell.",url:"https://www.tunnelbear.com/"},
  {id:"wg-easy",name:"wg-easy (self-host)",kind:"self-host",cost:"$0 on your server",tunnelsToday:true,sellable:true,
   how:"Docker WireGuard + web UI on a server you control; export client .conf, import here.",limits:"AGPL — run it, don't copy its code into Wicked. Sellable only on servers you control where resale is allowed.",url:"https://github.com/wg-easy/wg-easy"},
  {id:"pivpn",name:"PiVPN (self-host)",kind:"self-host",cost:"$0 on Pi/Linux",tunnelsToday:true,sellable:false,
   how:"Installer for WireGuard/OpenVPN on Raspberry Pi or small Linux box at home.",limits:"Home upload ceiling + port-forward/CGNAT limits; personal use.",url:"https://www.pivpn.io/"},
  {id:"algo",name:"Algo VPN (self-host)",kind:"self-host",cost:"$0 on your VPS",tunnelsToday:true,sellable:true,
   how:"Ansible playbooks deploy personal WireGuard/IPsec on your cloud server.",limits:"Needs a server you control; sellable only where provider terms allow resale.",url:"https://github.com/trailofbits/algo"},
  {id:"pritunl",name:"Pritunl (self-host)",kind:"self-host",cost:"$0 single host",tunnelsToday:true,sellable:true,
   how:"Web-UI OpenVPN/WireGuard server on your host; export client config.",limits:"Free tier is single-host; check license before commercial resale.",url:"https://pritunl.com/"},
  {id:"defguard",name:"Defguard (self-host)",kind:"self-host",cost:"$0 core",tunnelsToday:true,sellable:true,
   how:"WireGuard with SSO/MFA on your infrastructure.",limits:"Open-core — paid features gated; sellable only on your servers.",url:"https://defguard.net/"},
  {id:"zerotier",name:"ZeroTier (mesh backup)",kind:"mesh",cost:"$0 personal tier",tunnelsToday:false,sellable:false,
   how:"Join your own devices into a private mesh; exit node = your own IP.",limits:"Mesh, not a public-location VPN; personal tier terms apply.",url:"https://www.zerotier.com/"},
  {id:"easytier",name:"EasyTier (mesh backup)",kind:"mesh",cost:"$0 open source",tunnelsToday:false,sellable:false,
   how:"Self-hosted mesh with NAT traversal for reaching home devices.",limits:"Mesh only; exit is your own IP; no fake locations.",url:"https://github.com/EasyTier/EasyTier"},
  {id:"frp-cgnat",name:"frp / Rathole (CGNAT relay)",kind:"relay",cost:"$0 on your VPS",tunnelsToday:false,sellable:false,
   how:"Reverse-proxy your home WireGuard UDP port through a cheap/free VPS you control when CGNAT blocks port-forward.",limits:"Relay sees encrypted WireGuard only; adds latency; needs a public relay you control.",url:"https://github.com/fatedier/frp"},
];
export function backupChainTemplate(): BackupCandidate[] {
  const blank:QualitySample={latencyMs:null,jitterMs:null,lossPct:null,handshakeAgeSec:null,throughputMbps:null,loadPct:null};
  return [
    {id:"wicked-own",name:"Wicked own/home server",method:"WireGuard",priority:1,quality:blank,enabled:true,lastFailureAt:null,failures:0,sellable:true,note:"Primary — your server, sellable"},
    {id:"proton-free",name:"Proton VPN Free config",method:"WireGuard",priority:2,quality:blank,enabled:true,lastFailureAt:null,failures:0,sellable:false,note:"Backup — own account only"},
    {id:"hide-me-free",name:"hide.me Free config",method:"WireGuard",priority:3,quality:blank,enabled:true,lastFailureAt:null,failures:0,sellable:false,note:"Backup — own account only"},
    {id:"windscribe-free",name:"Windscribe Free config",method:"WireGuard",priority:4,quality:blank,enabled:true,lastFailureAt:null,failures:0,sellable:false,note:"Backup — data-capped"},
    {id:"riseup-app",name:"RiseupVPN official app",method:"OpenVPN (own app)",priority:5,quality:blank,enabled:true,lastFailureAt:null,failures:0,sellable:false,note:"Last resort — separate app"},
  ];
}
// Multi-WAN: rank internet links (fiber/cable/phone hotspot) for the tunnel underlay.
export interface WanLink { id:string; name:string; kind:"ethernet"|"wifi"|"hotspot"|"other"; up:boolean;
  latencyMs:number|null; downMbps:number|null; metered:boolean; }
export function rankWanLinks(links:WanLink[]): (WanLink&{score:number;reason:string})[] {
  return links.map(l=>{
    if(!l.up) return {...l,score:0,reason:"link down"};
    let score=50; const why:string[]=[];
    if(l.latencyMs!=null){score+=Math.max(-30,30-l.latencyMs/3);why.push(`${l.latencyMs}ms`);}
    if(l.downMbps!=null){score+=Math.min(25,l.downMbps/10);why.push(`${l.downMbps} Mbps`);}
    if(l.kind==="ethernet"){score+=10;why.push("wired");}
    if(l.metered){score-=25;why.push("metered — last resort");}
    return {...l,score:Math.round(clamp(score)),reason:why.join(" · ")||"no measurements"};
  }).sort((a,b)=>b.score-a.score);
}
// DNS-over-HTTPS fallback: encrypted DNS if tunnel DNS fails. DoH hides DNS
// from the local network but the DoH provider sees queries — said out loud.
export interface DohProvider { id:string; name:string; url:string; noLogClaim:string; }
export const DOH_PROVIDERS: DohProvider[] = [
  {id:"quad9",name:"Quad9",url:"https://dns.quad9.net/dns-query",noLogClaim:"nonprofit, malware-blocking, no-log claim"},
  {id:"cloudflare",name:"Cloudflare 1.1.1.1",url:"https://cloudflare-dns.com/dns-query",noLogClaim:"audited no-log claim; US company"},
  {id:"mullvad",name:"Mullvad DoH",url:"https://dns.mullvad.net/dns-query",noLogClaim:"no account needed; ad-blocking variants available"},
  {id:"adguard",name:"AdGuard DNS",url:"https://dns.adguard-dns.com/dns-query",noLogClaim:"ad/tracker blocking; check logging policy"},
];
export function dohFallbackOrder(primaryId:string): DohProvider[] {
  const p=DOH_PROVIDERS.find(d=>d.id===primaryId);
  return p?[p,...DOH_PROVIDERS.filter(d=>d.id!==primaryId)]:[...DOH_PROVIDERS];
}
export const STRINGS9={en:{title:"Backup connections",auto:"Auto-switch on failure",off:"OFF by default — you stay in control",
  quality:"Connection quality",chain:"Fallback chain (best first)",routes:"More backup routes",wan:"Multi-WAN links",doh:"DNS-over-HTTPS fallback"},
 es:{title:"Conexiones de respaldo",auto:"Cambio automático si falla",off:"APAGADO por defecto — tú decides",
  quality:"Calidad de conexión",chain:"Cadena de respaldo (mejor primero)",routes:"Más rutas de respaldo",wan:"Enlaces multi-WAN",doh:"Respaldo DNS-over-HTTPS"}};
export function t9(lang:"en"|"es",key:keyof typeof STRINGS9.en){return STRINGS9[lang][key]??STRINGS9.en[key];}
