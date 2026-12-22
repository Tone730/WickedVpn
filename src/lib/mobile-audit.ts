// v0.4.7: mobile/PWA upgrade plan, audit + signing readiness, performance
// budgets, extra protection. Honest: PWA cannot tunnel; native apps need
// store accounts + WireGuardKit/Android VpnService; audit/signing need
// paid third parties. Scores only count proven inputs.
export const V047 = "0.4.7";
export const MOBILE_PLAN = [
 {id:"pwa",name:"PWA companion (now)",tunnels:false,note:"Config import/QR/share, account check. Browsers cannot create a VPN tunnel — never claim it does."},
 {id:"android",name:"Android native",tunnels:true,note:"Kotlin + VpnService + WireGuard Android tunnel library; Play account + privacy/data-safety forms required."},
 {id:"ios",name:"iOS native",tunnels:true,note:"Swift + NetworkExtension packet-tunnel + WireGuardKit; Apple Developer account + VPN entitlement review required."},
 {id:"fdroid",name:"F-Droid / direct APK",tunnels:true,note:"Reproducible build, no trackers; signing key custody is John's."},
];
export function mobileVerdict(platform:string){
 const p=MOBILE_PLAN.find(x=>x.id===platform);
 if(!p) return {ok:false,error:"Unknown platform"};
 return {ok:true,tunnels:p.tunnels,note:p.note,sellable:p.tunnels?"Only on Wicked servers":"Never — companion only"};
}
// Audit readiness: points only for evidence supplied
export function auditScore(e:{noDataCode?:boolean;retention?:boolean;transparency?:boolean;pinnedBinaries?:boolean;testsPass?:boolean;reproBuild?:boolean;sbom?:boolean;threatModel?:boolean;incidentPlan?:boolean;externalAudit?:boolean}={}){
 const rows=[["No-data architecture in code",15,e.noDataCode],["Retention pruning enforced",10,e.retention],["Transparency endpoint live",10,e.transparency],["Pinned+hashed binaries",10,e.pinnedBinaries],["Tests passing",10,e.testsPass],["Reproducible build",10,e.reproBuild],["SBOM published",10,e.sbom],["Threat model documented",10,e.threatModel],["Incident plan",5,e.incidentPlan],["Independent audit done",10,e.externalAudit]] as const;
 const score=rows.reduce((s,r)=>s+(r[2]?r[1]:0),0);
 return {score,rows:rows.map(r=>({label:r[0],points:r[1],done:!!r[2]})),
  verdict:e.externalAudit?"Audited — publish report + fixes":score>=70?"Audit-ready: hire auditor, freeze scope, give source+server image":"Not audit-ready yet — close gaps first, don't pay an auditor to find basics"};
}
export function signingPlan(os:string){
 if(os==="windows") return {options:["Azure Trusted Signing (cheapest, identity validation, SmartScreen reputation builds)","OV cert (reputation builds over downloads)","EV cert (instant SmartScreen, priciest, hardware/cloud HSM)"],note:"Unsigned today = SmartScreen warning. Never share the signing key; CI uses OIDC/short-lived creds only."};
 if(os==="macos") return {options:["Developer ID + notarization"],note:"Needs Apple Developer account; hardened runtime + entitlements for NetworkExtension."};
 if(os==="android") return {options:["Play App Signing + upload key","Direct APK self-signed"],note:"Lose the key = lose update path. Back up offline."};
 return {options:[],note:"Unknown OS"};
}
// Performance budgets + adaptive polling (battery/CPU)
export function perfBudget(m:{bundleKb?:number|null;startupMs?:number|null;idleCpuPct?:number|null;pollMs?:number|null}={}){
 const chk=(v:number|null|undefined,limit:number,label:string)=>({label,value:v??null,limit,pass:v==null?null:v<=limit});
 const rows=[chk(m.bundleKb,1500,"JS bundle KB"),chk(m.startupMs,2000,"Startup ms"),chk(m.idleCpuPct,2,"Idle CPU %"),chk(m.pollMs,5000,"Status poll ms (max)")];
 return {rows,verdict:rows.some(r=>r.pass===false)?"Over budget — trim before adding features":rows.every(r=>r.pass===true)?"Within budget":"Unmeasured — no pass claimed"};
}
export function adaptivePollMs(phase:string,visible:boolean,charging=true){
 if(!visible) return 30000; if(phase==="connected") return charging?2000:5000;
 if(phase==="connecting") return 1000; return 10000;
}
// Protection: clipboard auto-clear + auto-lock decisions (OFF default in UI)
export function clipboardClearDelaySec(enabled:boolean){return enabled?30:0;}
export function shouldAutoLock(enabled:boolean,idleMin:number,limitMin=15){return !!enabled&&idleMin>=limitMin;}
export function cspCheck(csp:string){
 const need=["default-src 'self'","object-src 'none'","base-uri 'self'"];
 const missing=need.filter(n=>!String(csp||"").includes(n));
 const unsafe=/unsafe-inline|unsafe-eval|\*/.test(String(csp||""));
 return {ok:!missing.length&&!unsafe,missing,unsafe,note:unsafe?"Wildcard/unsafe directive present — tighten before audit":""};
}
export const SBOM_COMPONENTS=["electron","react","wireguard (bundled, pinned)","tor expert bundle (pinned)","openvpn (pinned)","amneziawg (pinned)","shadowsocks-rust (pinned)","xray-core (pinned)","hysteria2 (pinned)",".NET service"];
export function sbomText(version=V047){return ["# WickedVpn SBOM (summary) v"+version,"Generated from pinned component list; full SPDX from CI lockfiles.",...SBOM_COMPONENTS.map(c=>"- "+c)].join("\n");}
const S:Record<string,[string,string]>={title:["Mobile, audit, signing, performance (v0.4.7)","Móvil, auditoría, firma, rendimiento (v0.4.7)"]};
export const t047=(lang:string,k:string)=>S[k]?.[lang==="es"?1:0]??k;
