import { useEffect, useMemo, useRef, useState } from "react";
import VpnControls from "./VpnControls";
import { LeakSpeedPanel, AutomationPanel } from "./VpnExtras";
import HomeServerPanel from "./HomeServerPanel";
import { StatsIpPanel, DdnsPanel, SplitTunnelPanel, SettingsToolsPanel, logEvent } from "./EnhancePanel";
import { OnboardingWizard, ShortcutsDialog, loadOnboarding } from "./Enhance2Panel";
import { LocationMap, AccountPaymentPanel, ToolsPanel } from "./Enhance3Panel";
import { Enhance4Panel } from "./Enhance4Panel";
import { Enhance5Panel } from "./Enhance5Panel";
import { MethodsPanel } from "./MethodsPanel";
import { NetworkPanel } from "./NetworkPanel";
import SupportPanel from "./SupportPanel";
import { TunnelPanel } from "./TunnelPanel";
import { IpMapPanel } from "./IpMapPanel";
import { FreeRoutesPanel } from "./FreeRoutesPanel";
import { BackupPanel } from "./BackupPanel";
import { LayersPanel } from "./LayersPanel";
import { SetupPanel } from "./SetupPanel";
import { CategoriesPanel } from "./CategoriesPanel";
import { Methods2Panel } from "./Methods2Panel";
import { Methods3Panel } from "./Methods3Panel";
import { Methods4Panel } from "./Methods4Panel";
import { Methods5Panel } from "./Methods5Panel";
import { Methods6Panel } from "./Methods6Panel";
import { ServerSetupPanel } from "./ServerSetupPanel";
import GapsPanel from "./GapsPanel";
import MobileAuditPanel from "./MobileAuditPanel";
import SessionPanel from "./SessionPanel";
import MissingPanel from "./MissingPanel";
import MilestonePanel from "./MilestonePanel";
import AuditPanel from "./AuditPanel";
import { FreeConnectPanel } from "./FreeConnectPanel";
import { SimpleConnectPanel } from "./SimpleConnectPanel";
import { simpleConnectAction, ts, plainError } from "../lib/simpleconnect";
import { OwnLocationsPanel, GamingPanel } from "./OwnLocationsPanel";
import { connectAction } from "../lib/connect";
import { t, sanitizeLang, matchShortcut, type Lang } from "../lib/enhance2";
import { SAMPLE_LOCATIONS, rankLocations, validateDirectory, type VpnLocation } from "../lib/vpn-core";
import { sanitizeIdList, toggleFavorite, pushRecent, mergeAutomationRules, shouldAutoConnect } from "../lib/vpn-extras";
import { Activity, ArrowDownToLine, ArrowUpFromLine, ChevronDown, CircleHelp, Clock3, Command, Globe2, LayoutDashboard, LockKeyhole, MapPin, Network, Power, Search, Settings2, Shield, ShieldCheck, SlidersHorizontal, Sparkles, Wifi, Zap, Plus, Trash2, Gauge, RefreshCw, Eye, AlertTriangle, Star } from "lucide-react";

type Page = "Overview" | "Locations" | "Proxy manager" | "Security" | "Settings";
type ProxyProfile = { id:number; name:string; type:string; host:string; port:string; enabled:boolean };
type AppSettings = { launch:boolean; reconnect:boolean; notifications:boolean; telemetry:boolean; theme:string; autoUpdate:boolean; language:Lang };
const navItems:[Page, typeof LayoutDashboard][] = [["Overview",LayoutDashboard],["Locations",Globe2],["Proxy manager",Network],["Security",Shield],["Settings",Settings2]];
type LocRow={id:string;country:string;city:string;code:string;region:string;latency:number;load:number;kind:string;sample:boolean};
const toRow=(l:VpnLocation):LocRow=>({id:l.id,country:l.country,city:l.city,code:l.code,region:l.region,latency:l.latencyMs??0,load:l.loadPct??0,kind:l.kind,sample:l.sample});
function loadDirectory():LocRow[]{let rows=rankLocations(SAMPLE_LOCATIONS).map(toRow);try{const raw=JSON.parse(localStorage.getItem("wicked.verifiedDirectory")||"[]");const v=validateDirectory(raw);if(v.ok&&v.locations.length)rows=[...v.locations.map(toRow),...rows.filter(r=>!v.locations.some(l=>l.id===r.id))];}catch{}return rows;}
function loadIdList(key:string):string[]{try{return sanitizeIdList(JSON.parse(localStorage.getItem(key)||"[]"));}catch{return[];}}
const DEFAULT_SETTINGS:AppSettings={launch:false,reconnect:false,notifications:false,telemetry:false,theme:"Dark",autoUpdate:false,language:"en"};
function loadProfiles():ProxyProfile[]{try{const raw=JSON.parse(localStorage.getItem("wicked.proxyProfiles")||"[]");if(!Array.isArray(raw))return[];return raw.filter(p=>p&&typeof p.id==="number"&&typeof p.name==="string"&&typeof p.type==="string"&&typeof p.host==="string"&&typeof p.port==="string").map(p=>({...p,enabled:Boolean(p.enabled)}));}catch{return[];}}
function loadSelected():string{try{const v=localStorage.getItem("wicked.selectedLocation")||"";return loadDirectory().some(x=>x.city+", "+x.country===v)?v:"";}catch{return"";}}
function profileIdFor(selected:string):string{return selected.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,80)||"default";}
export default function App(){
 const [page,setPage]=useState<Page>("Overview"),[advanced,setAdvanced]=useState(()=>{try{return localStorage.getItem("wicked.advanced")==="1";}catch{return false;}});
 const [engineLabel,setEngineLabel]=useState("DESKTOP HOST · SERVICE UNKNOWN");
 const [query,setQuery]=useState(""),[region,setRegion]=useState("All regions"),[selected,setSelected]=useState(loadSelected),[proxyType,setProxyType]=useState("SOCKS5");
 const [profiles,setProfiles]=useState<ProxyProfile[]>(loadProfiles),[proxyName,setProxyName]=useState(""),[proxyHost,setProxyHost]=useState(""),[proxyPort,setProxyPort]=useState("1080");
 const [settings,setSettings]=useState<AppSettings>(()=>{try{const raw={...DEFAULT_SETTINGS,...JSON.parse(localStorage.getItem("wicked.preferences")||"{}")};return {...raw,language:sanitizeLang(raw.language)}}catch{return DEFAULT_SETTINGS}});
 const lang=settings.language;
 const [showOnboarding,setShowOnboarding]=useState(()=>!loadOnboarding().done);
 const [showShortcuts,setShowShortcuts]=useState(false);const [showFree,setShowFree]=useState(false);
 const [showAdvanced,setShowAdvanced]=useState(false);
 const [locations,setLocations]=useState<LocRow[]>(loadDirectory);
 const [favorites,setFavorites]=useState<string[]>(()=>loadIdList("wicked.favorites"));
 const [favOnly,setFavOnly]=useState(false);
 const [recents,setRecents]=useState<string[]>(()=>loadIdList("wicked.recents"));
 const autoConnectTried=useRef(false);
 const [phase,setPhase]=useState<string>("unknown"),[busy,setBusy]=useState(false),[connectError,setConnectError]=useState(""),[proxyError,setProxyError]=useState("");
 const [savedKind,setSavedKind]=useState<string>("none");
 const [autoConsent,setAutoConsent]=useState(false);
 const [simpleActive,setSimpleActive]=useState<string>("");
 const refreshSaved=async()=>{try{const r:any=await (window.wickedDesktop as any)?.simpleStatus?.();setSavedKind(r?.detail||"none");}catch{setSavedKind("none");}};
 useEffect(()=>{try{localStorage.setItem("wicked.advanced",advanced?"1":"0");}catch{} if(!advanced&&page!=="Overview"&&page!=="Settings")setPage("Overview");},[advanced]);
 useEffect(()=>{void refreshSaved();const t=window.setInterval(()=>void refreshSaved(),8000);return()=>window.clearInterval(t);},[]);
 useEffect(()=>{localStorage.setItem("wicked.proxyProfiles",JSON.stringify(profiles));},[profiles]);
 useEffect(()=>{localStorage.setItem("wicked.favorites",JSON.stringify(favorites));},[favorites]);
 useEffect(()=>{localStorage.setItem("wicked.recents",JSON.stringify(recents));},[recents]);
 useEffect(()=>{
  if(!window.wickedDesktop){setEngineLabel("SERVICE UNAVAILABLE");setPhase("unavailable");return;}
  let active=true;
  const refresh=async()=>{try{const result=await window.wickedDesktop!.status();if(!active)return;const phase=result.status?.phase;setPhase(phase||"unknown");setEngineLabel(phase==="connected"?"ENGINE CONNECTED":phase==="connecting"?"ENGINE CONNECTING":phase==="disconnecting"?"ENGINE DISCONNECTING":phase==="faulted"?"ENGINE ERROR":"ENGINE DISCONNECTED");}catch{if(active){setEngineLabel("SERVICE UNAVAILABLE");setPhase("unavailable");}}};
  void refresh();const timer=window.setInterval(refresh,4000);return()=>{active=false;window.clearInterval(timer);};
 },[]);
 useEffect(()=>{localStorage.setItem("wicked.preferences",JSON.stringify(settings));
  const t=settings.theme==="System"?(window.matchMedia("(prefers-color-scheme: light)").matches?"Light":"Dark"):settings.theme;
  document.documentElement.dataset.theme=t.toLowerCase();},[settings]);
 useEffect(()=>{try{selected?localStorage.setItem("wicked.selectedLocation",selected):localStorage.removeItem("wicked.selectedLocation");}catch{}},[selected]);
 const filtered=useMemo(()=>locations.filter(x=>(!favOnly||favorites.includes(x.id))&&(region==="All regions"||x.region===region)&&(`${x.country} ${x.city} ${x.code}`.toLowerCase().includes(query.toLowerCase()))),[query,region,favOnly,favorites]);
 const selectLocation=(x:LocRow)=>{setSelected(x.city+", "+x.country);setRecents(r=>pushRecent(r,x.id));setPage("Overview");};
 const selectedId=locations.find(x=>x.city+", "+x.country===selected)?.id??null;
 const applyVerifiedDirectory=(verified:VpnLocation[])=>setLocations(prev=>[...verified.map(toRow),...prev.filter(r=>!verified.some(l=>l.id===r.id))]);
 const addProxy=()=>{const host=proxyHost.trim();const port=Number(proxyPort);if(!proxyName.trim()){setProxyError("Give the profile a name.");return;}if(!/^[a-zA-Z0-9.-]+$/.test(host)||host.startsWith(".")||host.startsWith("-")||host.includes("..")){setProxyError("Host must be a hostname or IP address, with no scheme, spaces or path.");return;}if(!/^\d{1,5}$/.test(proxyPort)||port<1||port>65535){setProxyError("Port must be between 1 and 65535.");return;}setProxyError("");setProfiles(p=>[...p,{id:Date.now(),name:proxyName.trim(),type:proxyType,host,port:String(port),enabled:true}]);setProxyName("");setProxyHost("");setProxyPort("1080");};
 const connected=phase==="connected",transitioning=phase==="connecting"||phase==="disconnecting";
 const selectedRow=locations.find(x=>x.city+", "+x.country===selected);
 const action=connectAction({connected,transitioning,busy,selectedSample:selectedRow?selectedRow.sample:null});
 const connectDisabled=action==="working";
 const connectReason=connectError||(transitioning?ts(lang,"working"):connected?"Connected — tap to disconnect.":simpleActive?ts(lang,"stopSimple"):savedKind!=="none"?ts(lang,"saved"):"Tap CONNECT — 3 easy choices, no Settings digging.");
 const toggleConnection=async()=>{if(busy||transitioning)return;
  // v0.5.9 SIMPLE CONNECT: big button is the only path needed.
  const simple=simpleConnectAction({connected:connected||Boolean(simpleActive),transitioning,busy,hasSavedTunnel:savedKind!=="none"});
  if(simple==="choose"){setShowFree(true);setConnectError("");window.setTimeout(()=>document.getElementById("simple-connect-panel")?.scrollIntoView({behavior:"smooth",block:"start"}),60);return;}
  if(!window.wickedDesktop){setShowFree(true);return;}
  logEvent("info",(connected?"Disconnect":"Connect")+" requested (simple)");
  setBusy(true);setConnectError("");
  try{
   if(connected||simpleActive){
     if(simpleActive&&!connected){const r:any=await (window.wickedDesktop as any).simpleDisconnect?.();if(r&&r.success===false)setConnectError(plainError(r.errorCode,lang));else setSimpleActive("");}
     else{const r:any=await window.wickedDesktop.disconnect();if(r?.status?.phase)setPhase(r.status.phase);setSimpleActive("");}
   }
   else if(simple==="auto-connect"){
     if(savedKind==="vpnhood"&&!autoConsent){setConnectError(ts(lang,"consentAuto"));return;}
     const r:any=await (window.wickedDesktop as any).simpleConnect(autoConsent);
     if(r&&r.success===false){setConnectError(plainError(r.errorCode,lang));setShowFree(true);}
     else setSimpleActive(savedKind);
     if(r?.status?.phase)setPhase(r.status.phase);
     void refreshSaved();
   } else {
     const r:any=await window.wickedDesktop.connect(profileIdFor(selected));
     if(r&&r.success===false)setConnectError(plainError(r.errorCode,lang));
     if(r?.status?.phase)setPhase(r.status.phase);
   }
  }catch{setConnectError(plainError("SERVICE_UNAVAILABLE",lang));setPhase("unavailable");}
  finally{setBusy(false);}};
 const toggleSetting=(key:"launch"|"reconnect"|"notifications"|"telemetry")=>setSettings(s=>({...s,[key]:!s[key]}));
 // Notifications toggle (OFF by default) actually wired to the desktop shell.
 useEffect(()=>{window.wickedDesktop?.setNotifications?.(settings.notifications).catch(()=>{});},[settings.notifications]);
 // Launch on startup (OFF by default) wired to Windows login items.
 useEffect(()=>{window.wickedDesktop?.setLaunchOnStartup?.(settings.launch).catch(()=>{});},[settings.launch]);
 const prevPhase=useRef(phase);
 useEffect(()=>{if(settings.notifications&&prevPhase.current!==phase&&(phase==="connected"||phase==="faulted"))
   window.wickedDesktop?.notify?.("WICKED VPN",phase==="connected"?"Connected":"Connection issue").catch(()=>{});
  prevPhase.current=phase;},[phase,settings.notifications]);
 // Keyboard shortcuts: Ctrl+1..5 pages, Ctrl+K search, Ctrl+Enter connect, ? help, Esc close.
 useEffect(()=>{const onKey=(e:KeyboardEvent)=>{const a=matchShortcut({key:e.key,ctrlKey:e.ctrlKey,metaKey:e.metaKey,targetTag:(e.target as HTMLElement)?.tagName});
   if(!a)return;e.preventDefault();
   if(a.startsWith("page-"))setPage(navItems[Number(a.slice(5))][0]);
   else if(a==="search"){setPage("Locations");setTimeout(()=>document.querySelector<HTMLInputElement>(".searchbox input")?.focus(),50);}
   else if(a==="toggle-connect")void toggleConnection();
   else if(a==="help")setShowShortcuts(true);
   else if(a==="close"){setShowShortcuts(false);setShowOnboarding(false);}};
  window.addEventListener("keydown",onKey);return()=>window.removeEventListener("keydown",onKey);});
 // Auto-connect on launch: OFF by default, opt-in in Settings > Automation.
 // Fires at most once, only with a selected location and a live service;
 // the service still refuses honestly until the engine is ready.
 useEffect(()=>{if(autoConnectTried.current||phase!=="disconnected"||!selected)return;let rules;try{rules=mergeAutomationRules(JSON.parse(localStorage.getItem("wicked.automationRules")||"{}"));}catch{return;}if(!shouldAutoConnect(rules,{kind:"launch"}).connect)return;autoConnectTried.current=true;void toggleConnection();},[phase,selected]);
 return <div className="shell"><a className="skip-link" href="#main-content">Skip to content</a><aside className="side"><div className="brand"><img className="brand-image" src={`${import.meta.env.BASE_URL}logo.svg`} alt="Wicked VPN logo"/><div><b>WICKED<span>.</span></b><small>PRIVATE NETWORK</small></div></div><label>WORKSPACE</label><nav aria-label="Main navigation">{navItems.filter(([name])=>advanced||name==="Overview"||name==="Settings").map(([name,Icon])=><button className={page===name?"nav active":"nav"} onClick={()=>setPage(name)} key={name} aria-current={page===name?"page":undefined}><Icon size={17}/>{t(lang,name==="Overview"?"overview":name==="Locations"?"locations":name==="Proxy manager"?"proxy":name==="Security"?"security":"settings")}{name==="Security"&&<i/>}</button>)}</nav><div className="sidebottom"><div className="promo"><Sparkles size={18}/><b>Wicked, without limits.</b><p>Private networking tools, built with security at the core.</p><em>BETA v0.6.1</em></div><button className="help" onClick={()=>setPage("Settings")}><CircleHelp size={16}/> Help & diagnostics <span>↗</span></button><div className="user"><div className="avatar">W</div><div><b>Wicked user</b><small>Local profile</small></div><ChevronDown size={15}/></div></div></aside><main id="main-content" tabIndex={-1}><header><div className="crumb">WICKED VPN <b>/</b> {page}</div><div className="headright"><span className="engine"><i/> {engineLabel==="SERVICE UNAVAILABLE"?"SERVICE OFFLINE":engineLabel==="ENGINE CONNECTED"?"CONNECTED":engineLabel==="ENGINE CONNECTING"?"CONNECTING":engineLabel==="ENGINE DISCONNECTING"?"DISCONNECTING":engineLabel==="ENGINE ERROR"?"CONNECTION ISSUE":"NOT CONNECTED"}</span><button className="square" title={t(lang,"shortcuts")} aria-label={t(lang,"shortcuts")} onClick={()=>setShowShortcuts(true)}><Command size={16}/></button><div className="avatar">W</div></div></header><div className="content">
 <div className="heading"><div><div className="eyebrow"><i/> WELCOME TO YOUR PRIVATE NETWORK</div><h1>{page==="Overview"?t(lang,"heading"):page}</h1><p>{page==="Overview"?"Connect simply. Open Advanced mode when you need more control.":page==="Locations"?"Choose a destination. Sample locations are shown until real servers are configured.":page==="Proxy manager"?"Advanced tools for organizing proxy profiles.":page==="Security"?"See which protections are available and which still need implementation.":"Manage your application preferences."}</p></div><button className="mode" onClick={()=>{setAdvanced(v=>!v);if(advanced&&page==="Proxy manager")setPage("Overview");}} aria-pressed={advanced}><SlidersHorizontal size={15}/>{advanced?t(lang,"advancedMode"):t(lang,"simpleMode")}<span className={advanced?"switch on":"switch"}/></button></div>
 {page==="Overview"&&<><div className="hero"><section className="connect"><div className="kicker"><i/> CONNECTION STATUS <span>•••</span></div><div className="orb"><div/><div/><Shield size={34}/></div><h2>{engineLabel==="ENGINE CONNECTED"?t(lang,"connected"):engineLabel==="ENGINE CONNECTING"?"Connecting":engineLabel==="ENGINE DISCONNECTING"?"Disconnecting":engineLabel==="ENGINE ERROR"?"Connection error":engineLabel==="SERVICE UNAVAILABLE"?"Service unavailable":t(lang,"notConnected")}</h2><p>{engineLabel==="ENGINE CONNECTED"?"Wicked Core reports an active VPN session.":engineLabel==="SERVICE UNAVAILABLE"?"Wicked Core is unavailable. Your traffic is not protected.":"Wicked is not protecting your traffic yet."}</p><button className="connectbtn" disabled={connectDisabled} onClick={toggleConnection} title={connectReason}><Power size={17}/> {busy||transitioning?t(lang,"working"):connected||simpleActive?t(lang,"disconnect"):t(lang,"connect")}</button><small className="notice">{connectReason}</small>{savedKind==="vpnhood"&&!connected&&!simpleActive&&<label style={{display:"block"}}><input type="checkbox" checked={autoConsent} onChange={e=>setAutoConsent(e.target.checked)}/> {ts(lang,"consentAuto")}</label>}{showFree&&!connected&&<SimpleConnectPanel lang={lang} onConnected={(kind)=>{setShowFree(false);setSimpleActive(kind);void refreshSaved();}}/>}{advanced&&showFree&&!connected&&<FreeConnectPanel lang={lang} onGoSettings={()=>setPage("Settings")}/>}</section><div className="stack"><section className="location"><div className="kicker">SELECTED LOCATION <button onClick={()=>setPage("Locations")}><Search size={14}/> Browse</button></div><div className="locmain"><div className="globe">🌐</div><div><b>{selected||t(lang,"chooseLocation")}</b><small>{selected?"Selected locally · connect via Settings → Real tunnel":"Pick a server to get started"}</small></div><ChevronDown size={17}/></div><footer><span><MapPin size={13}/> {selected?"Saved selection":"No server selected"}</span><span><Activity size={13}/> — ms</span></footer></section><div className="metrics">{[["DOWNLOAD",ArrowDownToLine],["UPLOAD",ArrowUpFromLine]].map(([label,Icon]:any)=><section className="metric" key={label}><div className="kicker"><Icon size={14}/>{label}</div><strong>— <small>Mbps</small></strong><small>Waiting for connection</small></section>)}</div><section className="privacy"><div><LockKeyhole size={18}/></div><span><b>Privacy status</b><small>No active VPN tunnel detected</small></span><em>INACTIVE</em></section></div></div>{advanced&&<div className="lower"><section className="panel"><div className="panelhead"><div><label>SMART ROUTING</label><h3>Quick connect</h3></div><Zap size={18}/></div><div className="quick"><div><Globe2/></div><span><b>Fastest listed location</b><small>Sort by indicative directory latency</small></span><em>DEMO DATA</em></div><button className="outline" onClick={()=>setPage("Locations")}>Explore locations <span>→</span></button></section><section className="panel"><div className="panelhead"><div><label>DEVICE PROTECTION</label><h3>Security overview</h3></div><ShieldCheck size={18}/></div>{[["Kill switch",LockKeyhole],["DNS leak protection",Wifi],["Auto-reconnect",Clock3]].map(([name,Icon]:any)=><div className="security" key={name}><Icon size={15}/>{name}<b>{name==="Auto-reconnect"?"PREFERENCE ONLY":"NOT ACTIVE"}</b></div>)}</section></div>}{advanced&&<div className="advanced"><Activity size={18}/><span><b>Advanced diagnostics</b><small>Live handshake, traffic and IP checks are in Settings → Network / Milestone.</small></span><em>LIVE IN SETTINGS</em></div>}</>}
 {page==="Locations"&&<section className="module"><div className="module-toolbar"><div className="searchbox"><Search size={16}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder={t(lang,"search")}/></div><select value={region} onChange={e=>setRegion(e.target.value)}><option>All regions</option><option>Americas</option><option>Europe</option><option>Asia Pacific</option></select><button className="outline" style={{width:"auto",marginTop:0}} aria-pressed={favOnly} onClick={()=>setFavOnly(v=>!v)}><Star size={12}/> {t(lang,"favoritesOnly")}</button><span className="data-tag">SAMPLE DIRECTORY</span></div>{(favorites.length>0||recents.length>0)&&<div style={{display:"flex",gap:8,flexWrap:"wrap",marginBottom:12}}>{favorites.map(id=>locations.find(x=>x.id===id)).filter(Boolean).map((x:any)=><button key={"fav-"+x.id} className="outline" onClick={()=>selectLocation(x)}><Star size={12}/> {x.city}</button>)}{recents.filter(id=>!favorites.includes(id)).map(id=>locations.find(x=>x.id===id)).filter(Boolean).map((x:any)=><button key={"rec-"+x.id} className="outline" onClick={()=>selectLocation(x)}><Clock3 size={12}/> {x.city}</button>)}</div>}<div className="table-head"><span>LOCATION</span><span>LATENCY</span><span>SERVER LOAD</span><span>ACTION</span></div>{filtered.map(x=><div className="location-row" key={x.code+"-"+x.city}><div className="country-flag">{x.code}</div><div className="location-name"><b>{x.city} <button className="icon-btn" title={favorites.includes(x.id)?"Remove favorite":"Add favorite"} aria-pressed={favorites.includes(x.id)} aria-label={(favorites.includes(x.id)?"Remove favorite ":"Add favorite ")+x.city} onClick={()=>setFavorites(f=>toggleFavorite(f,x.id))}><Star size={13} fill={favorites.includes(x.id)?"currentColor":"none"}/></button></b><small>{x.country} · {x.kind}{x.sample?" · SAMPLE":""}</small></div><div className="latency"><Gauge size={14}/>{x.latency} ms</div><div className="load-cell"><div className="load-track"><i style={{width:x.load+"%"}}/></div><small>{x.load}%</small></div><button className="select-btn" onClick={()=>selectLocation(x)} aria-label={"Select "+x.city+", "+x.country}>{t(lang,"select")}</button></div>)}{filtered.length===0&&<div className="empty">No locations match that search.</div>}<div className="module-foot"><AlertTriangle size={14}/> Sample entries are illustrative, not live Wicked servers. Real connections today: your own/home WireGuard config or an assigned server (Settings → Real tunnel); sample picks never tunnel.</div></section>}
 {page==="Proxy manager"&&<><section className="module"><div className="module-title"><div><h2>{t(lang,"proxyProfiles")}</h2><p>Profile metadata is saved locally in this browser. No traffic is routed through them; do not store secrets here.</p></div><span className="data-tag">LOCAL PROFILE MANAGER</span></div>{profiles.length===0?<div className="empty-state"><Network size={27}/><b>No proxy profiles yet</b><span>Add a proxy endpoint below to start organizing your profiles.</span></div>:profiles.map(p=><div className="proxy-row" key={p.id}><div className="proxy-icon"><Network size={17}/></div><div className="proxy-details"><b>{p.name}</b><small>{p.type} · {p.host}:{p.port}</small></div><span className="profile-state">SAVED LOCALLY</span><button className="icon-btn" title="Remove profile" onClick={()=>setProfiles(v=>v.filter(x=>x.id!==p.id))}><Trash2 size={15}/></button></div>)}</section><section className="module add-module"><div className="module-title"><div><h2><Plus size={17}/> Add proxy profile</h2><p>Enter endpoint details. Authentication and secure secret storage are not implemented yet.</p></div></div><div className="form-grid"><label>PROFILE NAME<input value={proxyName} onChange={e=>setProxyName(e.target.value)} placeholder="My proxy"/></label><label>PROTOCOL<select value={proxyType} onChange={e=>setProxyType(e.target.value)}>{["SOCKS5","SOCKS5h","SOCKS4a","HTTP","HTTPS CONNECT","Shadowsocks","VLESS","VMess","Trojan","Hysteria2","TUIC"].map(t=><option key={t}>{t}</option>)}</select></label><label>HOST / IP<input value={proxyHost} onChange={e=>setProxyHost(e.target.value)} placeholder="proxy.example.com"/></label><label>PORT<input value={proxyPort} onChange={e=>setProxyPort(e.target.value)} inputMode="numeric" placeholder="1080"/></label></div>{proxyError&&<div className="module-foot"><AlertTriangle size={14}/> {proxyError}</div>}<button className="primary-action" onClick={addProxy}><Plus size={15}/> Save profile</button></section></>}
 {page==="Security"&&<><section className="module"><div className="module-title"><div><h2>{t(lang,"protection")}</h2><p>What each protection really does today — proven, experimental, or preference-only. Nothing here is claimed active without proof.</p></div><span className="status-pill">HONEST STATUS</span></div>{[[ "Kill switch (experimental opt-in, OFF default)","WFP policy installs before the tunnel and is read back; global leak-proof claim still needs the proof harness PASS on Windows.",LockKeyhole,"EXPERIMENTAL"],["DNS & IPv6 leak protection","Generated configs are full-tunnel with DNS inside and IPv6 covered; leak audit refuses unsafe configs.",Wifi,"IN CONFIG"],["Automatic reconnect","OFF by default; reconnects only after a verified tunnel faults, with backoff.",RefreshCw,"OPT-IN"],["Secure DNS","DoH fallback order + DNSCrypt stamp validation; tunnel DNS wins while connected.",ShieldCheck,"AVAILABLE"],["Tracker & malware blocking","DNS blocklist preferences only — not enforced in the tunnel yet.",Eye,"PREFERENCE ONLY"]].map(([title,desc,Icon,status]:any)=><div className="security-card" key={title}><Icon size={19}/><div><b>{title}</b><small>{desc}</small></div><span>{status}</span></div>)}</section><div className="module-foot"><AlertTriangle size={14}/> Trust only what is proven: connect, then check the IP pin moved and run the self-test (Settings → Milestone). Keep Mullvad until the benchmark passes on this PC.</div></>}
 {page==="Settings"&&<section className="module"><div className="module-title"><div><h2>{t(lang,"preferences")}</h2><p>Preferences save locally. Launch-on-startup and notifications are wired to Windows (OFF by default); diagnostics are never sent in this build.</p></div><span className="data-tag">LOCAL UI SETTINGS</span></div>{[["Launch on startup","Start Wicked when you sign in.","launch"],["Automatic reconnect","Remember to reconnect after a network interruption.","reconnect"],["Desktop notifications","Show connection and diagnostic notifications.","notifications"],["Share anonymous diagnostics","Preference only — no diagnostics are sent in this build, on or off.","telemetry"]].map(([title,desc,key]:any)=><div className="setting-row" key={key}><div><b>{title}</b><small>{desc}</small></div><button className={settings[key as keyof typeof settings]?"switch-control on":"switch-control"} onClick={()=>toggleSetting(key)} aria-label={"Toggle "+title} aria-pressed={Boolean(settings[key as keyof typeof settings])}><i/></button></div>)}<div className="setting-row"><div><b>{t(lang,"appearance")}</b><small>Choose the application color theme.</small></div><select value={settings.theme} onChange={e=>setSettings(s=>({...s,theme:e.target.value}))}><option>Dark</option><option>Light</option><option>Contrast</option><option>System</option></select></div><div className="setting-row"><div><b>{t(lang,"language")} / Language</b><small>English / Español</small></div><select value={lang} aria-label="Language / Idioma" onChange={e=>setSettings(s=>({...s,language:sanitizeLang(e.target.value)}))}><option value="en">English</option><option value="es">Español</option></select></div><button className="outline" onClick={()=>setShowOnboarding(true)}>Replay onboarding</button><button className="outline" onClick={()=>setShowShortcuts(true)}>{t(lang,"shortcuts")} (?)</button><button className="outline" onClick={()=>setShowAdvanced(v=>!v)}>{showAdvanced?"Hide":"Show"} advanced preferences <span>⌄</span></button>{showAdvanced&&<div className="advanced-settings"><b>Build information</b><small>Wicked VPN 0.6.1 · bundled WireGuard + Tor + engines · experimental kill-switch opt-in (OFF default)</small><small>Settings save locally. Full-use setup wizard is at the top of Settings.</small></div>}</section>}
 {page==="Overview"&&<><IpMapPanel lang={lang} phase={phase} simpleActive={simpleActive} locations={locations} selected={selected} onSelect={selectLocation}/><StatsIpPanel/></>}
 {page==="Locations"&&<><IpMapPanel lang={lang} phase={phase} simpleActive={simpleActive} locations={locations} selected={selected} onSelect={selectLocation}/><LocationMap locations={locations} lang={lang} onSelect={selectLocation}/></>}
 {page==="Security"&&<><LeakSpeedPanel/><SplitTunnelPanel/><ToolsPanel lang={lang}/></>}
 {page==="Settings"&&advanced&&<><OwnLocationsPanel lang={lang}/><GamingPanel lang={lang}/><SetupPanel lang={lang}/><GapsPanel lang={lang}/><SessionPanel lang={lang}/><AuditPanel lang={lang}/><MilestonePanel lang={lang}/><MissingPanel lang={lang} locations={locations}/><MobileAuditPanel lang={lang}/><CategoriesPanel lang={lang} locations={locations}/><Methods2Panel lang={lang}/><Methods3Panel lang={lang}/><Methods4Panel lang={lang}/><Methods5Panel lang={lang}/><ServerSetupPanel lang={lang}/><Methods6Panel lang={lang}/><LayersPanel lang={lang}/><BackupPanel lang={lang}/><FreeRoutesPanel lang={lang}/><TunnelPanel lang={lang}/><SupportPanel/><NetworkPanel lang={lang}/><MethodsPanel lang={lang}/><Enhance5Panel lang={lang}/><Enhance4Panel lang={lang}/><AccountPaymentPanel lang={lang}/><SettingsToolsPanel autoUpdate={settings.autoUpdate} onToggleAutoUpdate={()=>setSettings(s=>({...s,autoUpdate:!s.autoUpdate}))}/><DdnsPanel/><HomeServerPanel/><VpnControls/><AutomationPanel phase={phase} selectedLocationId={selectedId} favoritesCount={favorites.length} recentsCount={recents.length} directoryCount={locations.length} onDirectoryVerified={applyVerifiedDirectory}/></>}
 <div className="disclaimer"><ShieldCheck size={14}/> {t(lang,"disclaimer")}</div>
 </div>{showOnboarding&&<OnboardingWizard lang={lang} onClose={()=>setShowOnboarding(false)}/>}{showShortcuts&&<ShortcutsDialog lang={lang} onClose={()=>setShowShortcuts(false)}/>}</main></div>
}