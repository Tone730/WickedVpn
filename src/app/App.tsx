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
import { ConnectionOptionsPanel } from "./ConnectionOptionsPanel";
import { UpdateBanner, UpdateSettingsRow, useUpdateStatus } from "./UpdatePanel";
import { loadConnectionOptions } from "../lib/connection-options";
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
import { Round2Panel } from "./Round2Panel";
import { SpeedPanel } from "./SpeedPanel";
import { LocationsPicker, LeakCheckPanel } from "./Round4Panel";
import { notificationForPhase } from "../lib/round4";
import { autoConnectPlan, networkReturnPlan, formatSessionTime } from "../lib/ip-privacy";
import { THEMES, sanitizeTheme, themeDataset, motionEnabled, connectSequence, connectProgress, tiltVars } from "../lib/vfx";
import { simpleConnectAction, ts, plainError } from "../lib/simpleconnect";
import { OwnLocationsPanel, GamingPanel } from "./OwnLocationsPanel";
import { t, sanitizeLang, matchShortcut, type Lang } from "../lib/enhance2";
import { SAMPLE_LOCATIONS, rankLocations, validateDirectory, type VpnLocation } from "../lib/vpn-core";
import { sanitizeIdList, toggleFavorite, pushRecent, mergeAutomationRules, shouldAutoConnect } from "../lib/vpn-extras";
import { Activity, ChevronRight, CircleHelp, Clock3, Command, Globe2, LayoutDashboard, LockKeyhole, MapPin, Network, Power, Search, Settings2, Shield, ShieldCheck, SlidersHorizontal, Wifi, Plus, Trash2, Gauge, RefreshCw, Eye, AlertTriangle, Star, Server } from "lucide-react";

// v0.7.5 DEEP REMAKE (John: "deep deep remake of everything, make it work").
// Mullvad-style simple shell: map first, ONE big CONNECT, real Wicked
// server, honest status. Every catalog/research panel is buried in the
// Advanced page (OFF by default) — simple mode has no dead ends, no
// sample locations pretending to tunnel, no fake metrics.
type Page = "Overview" | "Locations" | "Security" | "Settings" | "Advanced";
type ProxyProfile = { id:number; name:string; type:string; host:string; port:string; enabled:boolean };
type AppSettings = { autoConnect:boolean; launch:boolean; startMinimized:boolean; reconnect:boolean; notifications:boolean; telemetry:boolean; theme:string; updateCheck:boolean; language:Lang; motion:boolean };
const navItems:[Page, typeof LayoutDashboard][] = [["Overview",LayoutDashboard],["Locations",Globe2],["Security",Shield],["Settings",Settings2],["Advanced",SlidersHorizontal]];
type LocRow={id:string;country:string;city:string;code:string;region:string;latency:number;load:number;kind:string;sample:boolean};
const toRow=(l:VpnLocation):LocRow=>({id:l.id,country:l.country,city:l.city,code:l.code,region:l.region,latency:l.latencyMs??0,load:l.loadPct??0,kind:l.kind,sample:l.sample});
function loadDirectory():LocRow[]{let rows=rankLocations(SAMPLE_LOCATIONS).map(toRow);try{const raw=JSON.parse(localStorage.getItem("wicked.verifiedDirectory")||"[]");const v=validateDirectory(raw);if(v.ok&&v.locations.length)rows=[...v.locations.map(toRow),...rows.filter(r=>!v.locations.some(l=>l.id===r.id))];}catch{}return rows;}
function loadIdList(key:string):string[]{try{return sanitizeIdList(JSON.parse(localStorage.getItem(key)||"[]"));}catch{return[];}}
const DEFAULT_SETTINGS:AppSettings={autoConnect:false,launch:false,startMinimized:false,reconnect:false,notifications:false,telemetry:false,theme:"Wicked",updateCheck:true,language:"en",motion:true};
function loadProfiles():ProxyProfile[]{try{const raw=JSON.parse(localStorage.getItem("wicked.proxyProfiles")||"[]");if(!Array.isArray(raw))return[];return raw.filter(p=>p&&typeof p.id==="number"&&typeof p.name==="string"&&typeof p.type==="string"&&typeof p.host==="string"&&typeof p.port==="string").map(p=>({...p,enabled:Boolean(p.enabled)}));}catch{return[];}}
function loadSelected():string{try{const v=localStorage.getItem("wicked.selectedLocation")||"";return loadDirectory().some(x=>x.city+", "+x.country===v)?v:"";}catch{return"";}}
const L=(lang:Lang,en:string,es:string)=>lang==="es"?es:en;
export default function App(){
 const [page,setPage]=useState<Page>("Overview"),[advanced,setAdvanced]=useState(()=>{try{return localStorage.getItem("wicked.advanced")==="1";}catch{return false;}});
 const [query,setQuery]=useState(""),[region,setRegion]=useState("All regions"),[selected,setSelected]=useState(loadSelected),[proxyType,setProxyType]=useState("SOCKS5");
 const [profiles,setProfiles]=useState<ProxyProfile[]>(loadProfiles),[proxyName,setProxyName]=useState(""),[proxyHost,setProxyHost]=useState(""),[proxyPort,setProxyPort]=useState("1080");
 const [settings,setSettings]=useState<AppSettings>(()=>{try{const raw={...DEFAULT_SETTINGS,...JSON.parse(localStorage.getItem("wicked.preferences")||"{}")};return {...raw,autoConnect:raw.autoConnect===true,launch:raw.launch===true,startMinimized:raw.startMinimized===true,reconnect:raw.reconnect===true,notifications:raw.notifications===true,updateCheck:raw.updateCheck!==false,language:sanitizeLang(raw.language),theme:sanitizeTheme(raw.theme),motion:raw.motion!==false}}catch{return DEFAULT_SETTINGS}});
 const lang=settings.language;
 const [showOnboarding,setShowOnboarding]=useState(()=>!loadOnboarding().done);
 const [showShortcuts,setShowShortcuts]=useState(false);const [showFree,setShowFree]=useState(false);
 const [locations,setLocations]=useState<LocRow[]>(loadDirectory);
 const [favorites,setFavorites]=useState<string[]>(()=>loadIdList("wicked.favorites"));
 const [favOnly,setFavOnly]=useState(false);
 const [recents,setRecents]=useState<string[]>(()=>loadIdList("wicked.recents"));
 const autoConnectTried=useRef(false);const manualStop=useRef(false);const wasConnected=useRef(false);
 const [connectedSince,setConnectedSince]=useState<number|null>(null);const [nowTick,setNowTick]=useState(Date.now());
 const [phase,setPhase]=useState<string>("unknown"),[busy,setBusy]=useState(false),[connectError,setConnectError]=useState(""),[proxyError,setProxyError]=useState("");
 const [savedKind,setSavedKind]=useState<string>("none");
 const [accountSaved,setAccountSaved]=useState(false);
 const [killOptIn,setKillOptIn]=useState(()=>{try{return localStorage.getItem("wicked.killSwitchOptIn")==="1";}catch{return false;}});
 const [killActive,setKillActive]=useState(false);
 const [autoConsent,setAutoConsent]=useState(false);
 const [simpleActive,setSimpleActive]=useState<string>("");
 const [notice,setNotice]=useState("");
 const [traffic,setTraffic]=useState<{rx:number;tx:number;hs:string|null}>({rx:0,tx:0,hs:null});
 const reconnectTried=useRef(false);
 const refreshSaved=async()=>{try{const d=window.wickedDesktop as any;const r=await d?.simpleStatus?.();setSavedKind(r?.detail||"none");const a=await d?.accountStatus?.();setAccountSaved(a?.detail==="saved");}catch{setSavedKind("none");}};
 useEffect(()=>{try{localStorage.setItem("wicked.advanced",advanced?"1":"0");}catch{} if(!advanced&&page==="Advanced")setPage("Overview");},[advanced]);
 useEffect(()=>{void refreshSaved();const tm=window.setInterval(()=>void refreshSaved(),8000);return()=>window.clearInterval(tm);},[]);
 useEffect(()=>{localStorage.setItem("wicked.proxyProfiles",JSON.stringify(profiles));},[profiles]);
 useEffect(()=>{localStorage.setItem("wicked.favorites",JSON.stringify(favorites));},[favorites]);
 useEffect(()=>{localStorage.setItem("wicked.recents",JSON.stringify(recents));},[recents]);
 useEffect(()=>{
  if(!window.wickedDesktop){setPhase("unavailable");return;}
  let active=true;
  const refresh=async()=>{try{const result:any=await window.wickedDesktop!.status();if(!active)return;setPhase(result.status?.phase||"unknown");setKillActive(Boolean(result.status?.killSwitchActive));setTraffic({rx:result.status?.rxBytes||0,tx:result.status?.txBytes||0,hs:result.status?.lastHandshakeAt||null});}catch{if(active)setPhase("unavailable");}};
  void refresh();const timer=window.setInterval(refresh,4000);return()=>{active=false;window.clearInterval(timer);};
 },[]);
 useEffect(()=>{localStorage.setItem("wicked.preferences",JSON.stringify(settings));
  const ds=themeDataset(sanitizeTheme(settings.theme),window.matchMedia("(prefers-color-scheme: light)").matches);
  document.documentElement.dataset.theme=ds.theme;document.documentElement.dataset.accent=ds.accent;
  document.documentElement.dataset.motion=motionEnabled(settings.motion,window.matchMedia("(prefers-reduced-motion: reduce)").matches)?"on":"off";},[settings]);
 useEffect(()=>{try{selected?localStorage.setItem("wicked.selectedLocation",selected):localStorage.removeItem("wicked.selectedLocation");}catch{}},[selected]);
 const filtered=useMemo(()=>locations.filter(x=>(!favOnly||favorites.includes(x.id))&&(region==="All regions"||x.region===region)&&(`${x.country} ${x.city} ${x.code}`.toLowerCase().includes(query.toLowerCase()))),[query,region,favOnly,favorites,locations]);
 const selectLocation=(x:LocRow)=>{setSelected(x.city+", "+x.country);setRecents(r=>pushRecent(r,x.id));setPage("Overview");};
 const selectedId=locations.find(x=>x.city+", "+x.country===selected)?.id??null;
 const applyVerifiedDirectory=(verified:VpnLocation[])=>setLocations(prev=>[...verified.map(toRow),...prev.filter(r=>!verified.some(l=>l.id===r.id))]);
 const addProxy=()=>{const host=proxyHost.trim();const port=Number(proxyPort);if(!proxyName.trim()){setProxyError("Give the profile a name.");return;}if(!/^[a-zA-Z0-9.-]+$/.test(host)||host.startsWith(".")||host.startsWith("-")||host.includes("..")){setProxyError("Host must be a hostname or IP address, with no scheme, spaces or path.");return;}if(!/^\d{1,5}$/.test(proxyPort)||port<1||port>65535){setProxyError("Port must be between 1 and 65535.");return;}setProxyError("");setProfiles(p=>[...p,{id:Date.now(),name:proxyName.trim(),type:proxyType,host,port:String(port),enabled:true}]);setProxyName("");setProxyHost("");setProxyPort("1080");};
 useEffect(()=>{if(phase==="faulted"&&simpleActive==="wireguard")setSimpleActive("");},[phase,simpleActive]); // v0.8.7: a faulted tunnel must not keep showing CONNECTED
 const connected=phase==="connected"||Boolean(simpleActive),transitioning=phase==="connecting"||phase==="disconnecting";
 const connectReason=connectError||(transitioning?ts(lang,"working"):connected?L(lang,"Connected — tap DISCONNECT to stop.","Conectado — toca DESCONECTAR para parar."):simpleActive?ts(lang,"stopSimple"):savedKind!=="none"?ts(lang,"saved"):accountSaved?L(lang,"Account saved — tap CONNECT, no config file.","Cuenta guardada — toca CONECTAR, sin archivo."):L(lang,"Tap CONNECT — your Wicked server, automatic.","Toca CONECTAR — tu servidor Wicked, automático."));
 const openSheet=(keepError=false)=>{setShowFree(true);if(!keepError)setConnectError(""); // v0.8.0: failure paths set the exact error THEN open the sheet — clearing it here hid the reason from John (photo: sheet open, no error)
  window.setTimeout(()=>document.getElementById("simple-connect-panel")?.scrollIntoView({behavior:"smooth",block:"start"}),60);};
 const toggleConnection=async()=>{if(busy||transitioning)return;if(!connected)manualStop.current=false;
  const simple=simpleConnectAction({connected,transitioning,busy,hasSavedTunnel:savedKind!=="none"});
  // Account remembered: CONNECT provisions straight from the Wicked
  // server, no sheet, no choices — works right off the jump.
  if(simple!=="disconnect"&&simple!=="working"&&accountSaved&&window.wickedDesktop){ // v0.7.8: saved account always re-provisions fresh (new key/peer/config) — a stale saved tunnel from a failed attempt must never shadow CONNECT
    setBusy(true);setConnectError("");
    try{const r:any=await (window.wickedDesktop as any).provisionConnect("","",killOptIn,loadConnectionOptions());
      if(r&&r.success===false){setConnectError(r.detail?`${plainError(r.errorCode,lang)} (${r.detail})`:plainError(r.errorCode,lang));openSheet(true);}
      else{setSimpleActive("wireguard");setRecents(r=>pushRecent(r,"wicked-1"));if(r?.status?.phase)setPhase(r.status.phase);void refreshSaved();}
    }catch{setConnectError(plainError("SERVICE_UNAVAILABLE",lang));}
    finally{setBusy(false);}
    return;}
  if(simple==="choose"){openSheet();return;}
  if(!window.wickedDesktop){openSheet();return;}
  logEvent("info",(connected?"Disconnect":"Connect")+" requested (simple)");
  setBusy(true);setConnectError("");
  try{
   if(connected){
     // v0.8.7: manual DISCONNECT must stick — auto-connect/reconnect
     // effects must never fire off the phase change it causes.
     autoConnectTried.current=true;reconnectTried.current=true;manualStop.current=true;
     if(simpleActive&&phase!=="connected"){const r:any=await (window.wickedDesktop as any).simpleDisconnect?.();if(r&&r.success===false)setConnectError(plainError(r.errorCode,lang));else{setSimpleActive("");setPhase("disconnected");}}
     else{const r:any=await window.wickedDesktop.disconnect();if(r&&r.success===false)setConnectError(plainError(r.errorCode,lang));else{setPhase(r?.status?.phase||"disconnected");setSimpleActive("");}}
   }
   else if(simple==="auto-connect"){
     if(savedKind==="vpnhood"&&!autoConsent){setConnectError(ts(lang,"consentAuto"));return;}
     const r:any=await (window.wickedDesktop as any).simpleConnect(autoConsent,killOptIn);
     if(r&&r.success===false){setConnectError(r.detail?`${plainError(r.errorCode,lang)} (${r.detail})`:plainError(r.errorCode,lang));openSheet(true);}
     else setSimpleActive(savedKind);
     if(r?.status?.phase)setPhase(r.status.phase);
     void refreshSaved();
   }
  }catch{setConnectError(plainError("SERVICE_UNAVAILABLE",lang));setPhase("unavailable");}
  finally{setBusy(false);}};
 const updateStatus=useUpdateStatus();
 useEffect(()=>{(window as any).wickedDesktop?.updateSetAutoCheck?.(settings.updateCheck).catch(()=>{});},[settings.updateCheck]);
 const toggleSetting=(key:"autoConnect"|"launch"|"startMinimized"|"reconnect"|"notifications"|"telemetry")=>setSettings(s=>({...s,[key]:!s[key]}));
 useEffect(()=>{window.wickedDesktop?.setNotifications?.(settings.notifications).catch(()=>{});},[settings.notifications]);
 useEffect(()=>{window.wickedDesktop?.setLaunchOnStartup?.(settings.launch,settings.startMinimized).catch(()=>{});},[settings.launch,settings.startMinimized]);
 const prevPhase=useRef(phase);
 useEffect(()=>{const msg=settings.notifications?notificationForPhase(prevPhase.current,phase,lang==="es"):null;
   if(msg)window.wickedDesktop?.notify?.("WICKED VPN",msg).catch(()=>{});
  prevPhase.current=phase;},[phase,settings.notifications,lang]);
 useEffect(()=>{const onKey=(e:KeyboardEvent)=>{const a=matchShortcut({key:e.key,ctrlKey:e.ctrlKey,metaKey:e.metaKey,targetTag:(e.target as HTMLElement)?.tagName});
   if(!a)return;e.preventDefault();
   if(a.startsWith("page-")){const p=navItems[Number(a.slice(5))][0];if(p!=="Advanced"||advanced)setPage(p);}
   else if(a==="search"){setPage("Locations");setTimeout(()=>document.querySelector<HTMLInputElement>(".searchbox input")?.focus(),50);}
   else if(a==="toggle-connect")void toggleConnection();
   else if(a==="help")setShowShortcuts(true);
   else if(a==="close"){setShowShortcuts(false);setShowOnboarding(false);}};
  window.addEventListener("keydown",onKey);return()=>window.removeEventListener("keydown",onKey);});
 useEffect(()=>{if(!settings.reconnect||phase!=="faulted"||reconnectTried.current||manualStop.current||!accountSaved)return;
   reconnectTried.current=true;setNotice(L(lang,"Tunnel faulted — auto-reconnecting once (opt-in).","Túnel falló — reconectando una vez (opt-in)."));
   const tm=window.setTimeout(()=>void toggleConnection(),3000);return()=>window.clearTimeout(tm);},[phase,settings.reconnect,savedKind]);
 useEffect(()=>{if(phase==="connected")reconnectTried.current=false;},[phase]);
 useEffect(()=>{const plan=autoConnectPlan({enabled:settings.autoConnect,phase,accountSaved,tried:autoConnectTried.current,manualStop:manualStop.current});
   if(plan.action==="connect"){autoConnectTried.current=true;setNotice(plan.reason);void toggleConnection();return;}
   if(plan.action==="skip"&&settings.autoConnect&&phase==="disconnected"&&!autoConnectTried.current&&!manualStop.current){autoConnectTried.current=true;setNotice(plan.reason);return;}
   if(autoConnectTried.current||manualStop.current||phase!=="disconnected"||!accountSaved)return;let rules;try{rules=mergeAutomationRules(JSON.parse(localStorage.getItem("wicked.automationRules")||"{}"));}catch{return;}if(!shouldAutoConnect(rules,{kind:"launch"}).connect)return;autoConnectTried.current=true;void toggleConnection();},[phase,savedKind,settings.autoConnect,accountSaved]);
 useEffect(()=>{if(connected){wasConnected.current=true;setConnectedSince(v=>v??Date.now());}else setConnectedSince(null);},[connected]);
 useEffect(()=>{if(!connected)return;const tm=window.setInterval(()=>setNowTick(Date.now()),1000);return()=>window.clearInterval(tm);},[connected]);
 useEffect(()=>{const onOnline=()=>{if(networkReturnPlan({reconnectEnabled:settings.reconnect,phase,manualStop:manualStop.current,wasConnected:wasConnected.current})&&accountSaved){setNotice(L(lang,"Network is back \u2014 reconnecting once (opt-in).","La red volvi\u00f3 \u2014 reconectando una vez (opt-in)."));void toggleConnection();}};
   window.addEventListener("online",onOnline);return()=>window.removeEventListener("online",onOnline);});
 const forgetAll=async()=>{try{const r:any=await (window.wickedDesktop as any)?.simpleForget?.();
   if(r&&r.success===false)setNotice(plainError(r.errorCode,lang));
   else{setSavedKind("none");setSimpleActive("");setNotice(L(lang,"Saved tunnel forgotten. Next CONNECT asks again.","Túnel guardado borrado. El próximo CONECTAR preguntará de nuevo."));void refreshSaved();}
  }catch{setNotice(plainError("SERVICE_UNAVAILABLE",lang));}};
 const statusLabel=phase==="unavailable"?L(lang,"SERVICE OFFLINE","SERVICIO APAGADO"):connected?L(lang,"CONNECTED","CONECTADO"):phase==="connecting"?L(lang,"CONNECTING","CONECTANDO"):phase==="disconnecting"?L(lang,"DISCONNECTING","DESCONECTANDO"):phase==="faulted"?L(lang,"CONNECTION ISSUE","PROBLEMA DE CONEXIÓN"):L(lang,"NOT CONNECTED","NO CONECTADO");
 const realLocations=locations.filter(x=>!x.sample);
 const seq=connectSequence({phase,busy,connected,accountSaved,es:lang==="es"});
 const seqPct=connectProgress(seq);
 const tilt=(e:React.PointerEvent<HTMLElement>)=>{const r=e.currentTarget.getBoundingClientRect();const v=tiltVars(e.clientX-r.left,e.clientY-r.top,r.width,r.height);e.currentTarget.style.setProperty("--mx",v.mx);e.currentTarget.style.setProperty("--my",v.my);e.currentTarget.style.setProperty("--rx",v.rx);e.currentTarget.style.setProperty("--ry",v.ry);};
 return <div className="shell"><a className="skip-link" href="#main-content">Skip to content</a><aside className="side"><div className="brand"><img className="brand-image" src={`${import.meta.env.BASE_URL}logo.svg`} alt="Wicked VPN logo"/><div><b>WICKED<span>.</span></b><small>PRIVATE NETWORK</small></div></div><label>WORKSPACE</label><nav aria-label="Main navigation">{navItems.filter(([name])=>advanced||name!=="Advanced").map(([name,Icon])=><button className={page===name?"nav active":"nav"} onClick={()=>setPage(name)} key={name} aria-current={page===name?"page":undefined}><Icon size={17}/>{name==="Advanced"?L(lang,"Advanced","Avanzado"):t(lang,name==="Overview"?"overview":name==="Locations"?"locations":name==="Security"?"security":"settings")}{name==="Security"&&<i/>}</button>)}</nav><div className="sidebottom"><div className="promo"><Server size={18}/><b>{L(lang,"Your Wicked server is live.","Tu servidor Wicked está activo.")}</b><p>{accountSaved?L(lang,"Account saved on this PC. One tap connects.","Cuenta guardada en esta PC. Un toque conecta."):L(lang,"Tap CONNECT — automatic, nothing to type.","Toca CONECTAR — automático, nada que escribir.")}</p><em>BETA v0.8.10</em></div><button className="help" onClick={()=>setPage("Security")}><CircleHelp size={16}/> {L(lang,"Help & protection","Ayuda y protección")} <span>↗</span></button></div></aside><main id="main-content" tabIndex={-1}><header><div className="crumb">WICKED VPN <b>/</b> {page}</div><div className="headright"><span className={"engine"+(connected?" live":transitioning||busy?" working":"")} role="status" aria-live="polite"><i/> {statusLabel}</span><button className="square" title={t(lang,"shortcuts")} aria-label={t(lang,"shortcuts")} onClick={()=>setShowShortcuts(true)}><Command size={16}/></button></div></header><div className="content page-enter" key={page}><UpdateBanner lang={lang} status={updateStatus}/>
 <div className="heading"><div><div className="eyebrow"><i/> {L(lang,"WELCOME TO YOUR PRIVATE NETWORK","BIENVENIDO A TU RED PRIVADA")}</div><h1>{page==="Overview"?t(lang,"heading"):page==="Advanced"?L(lang,"Advanced","Avanzado"):page}</h1><p>{page==="Overview"?L(lang,"One button. Your server. Nothing else to dig through.","Un botón. Tu servidor. Nada más que buscar."):page==="Locations"?L(lang,"Real Wicked servers only. Sample catalog lives in Advanced.","Solo servidores Wicked reales. El catálogo de muestra vive en Avanzado."):page==="Security"?L(lang,"What is proven, what is experimental — said plainly.","Lo probado y lo experimental — dicho claramente."):page==="Advanced"?L(lang,"Every tool and catalog, out of the way until you want it.","Todas las herramientas y catálogos, fuera del camino hasta que los quieras."):L(lang,"Your preferences, saved on this PC.","Tus preferencias, guardadas en esta PC.")}</p></div><button className="mode" onClick={()=>setAdvanced(v=>!v)} aria-pressed={advanced}><SlidersHorizontal size={15}/>{advanced?t(lang,"advancedMode"):t(lang,"simpleMode")}<span className={advanced?"switch on":"switch"}/></button></div>
 {page==="Overview"&&<><section className="connect glass-tilt" onPointerMove={tilt} aria-label={L(lang,"Connection","Conexión")}><div className="kicker"><i/> {L(lang,"CONNECTION","CONEXIÓN")}</div><h2>{connected?t(lang,"connected"):phase==="connecting"?L(lang,"Connecting…","Conectando…"):phase==="disconnecting"?L(lang,"Disconnecting…","Desconectando…"):phase==="faulted"?L(lang,"Connection error","Error de conexión"):phase==="unavailable"?L(lang,"Service unavailable","Servicio no disponible"):t(lang,"notConnected")}</h2><p>{connected?L(lang,"Tunnel is up. Check the map pin moved to your server.","Túnel activo. Revisa que el pin se movió a tu servidor."):phase==="unavailable"?L(lang,"Wicked service is offline. Your traffic is not protected.","El servicio Wicked está apagado. Tu tráfico no está protegido."):L(lang,"Your traffic is not protected yet.","Tu tráfico aún no está protegido.")}</p>{<button className={connected?"connectbtn disconnectbtn":"connectbtn"} disabled={busy||transitioning} onClick={toggleConnection} title={connectReason}><Power size={17}/> {busy||transitioning?t(lang,"working"):connected?t(lang,"disconnect"):t(lang,"connect")}</button>}{connectError?<div role="alert" style={{border:"1px solid #e5484d",borderRadius:8,padding:"10px 12px",fontSize:15,margin:"8px 0"}}>{connectError}</div>:<small className="notice" role="status">{connectReason}</small>}{connected&&connectedSince&&<small className="notice" role="status">{L(lang,"Connected for","Conectado por")} {formatSessionTime((nowTick-connectedSince)/1000)}</small>}<div className="connect-seq" role="list" aria-label={L(lang,"Connection progress","Progreso de conexión")}><div className="seq-bar" aria-hidden="true"><i style={{width:seqPct+"%"}}/></div><ol>{seq.map(st=><li key={st.id} role="listitem" className={"seq-step "+st.state} aria-current={st.state==="active"?"step":undefined}><span aria-hidden="true">{st.state==="done"?"✓":st.state==="error"?"!":"•"}</span>{st.label}</li>)}</ol></div>{savedKind==="vpnhood"&&!connected&&<label style={{display:"block"}}><input type="checkbox" checked={autoConsent} onChange={e=>setAutoConsent(e.target.checked)}/> {ts(lang,"consentAuto")}</label>}{showFree&&<><SimpleConnectPanel lang={lang} killOptIn={killOptIn} initialError={connectError} connected={connected} onConnected={(kind)=>{setSimpleActive(kind);void refreshSaved();}} onDisconnected={()=>{autoConnectTried.current=true;reconnectTried.current=true;manualStop.current=true;setSimpleActive("");setPhase("disconnected");setShowFree(false);}}/><button className="outline" onClick={()=>setShowFree(false)}>{L(lang,"Close","Cerrar")}</button></>}</section><IpMapPanel lang={lang} phase={phase} simpleActive={simpleActive} locations={advanced?locations:realLocations} selected={selected} onSelect={selectLocation} simple={!advanced}/>
 <button className="location" style={{width:"100%",textAlign:"left",cursor:"pointer"}} onClick={()=>setPage("Locations")} aria-label={L(lang,"Choose location","Elegir ubicación")}><div className="kicker"><Server size={14}/> {L(lang,"WICKED SERVER","SERVIDOR WICKED")}</div><div className="locmain"><div className="globe">🌐</div><div><b>{L(lang,"United States — automatic","Estados Unidos — automático")}</b><small>{savedKind!=="none"?L(lang,"Saved tunnel ready — CONNECT uses it.","Túnel guardado listo — CONECTAR lo usa."):accountSaved?L(lang,"Account saved — CONNECT provisions automatically.","Cuenta guardada — CONECTAR aprovisiona automáticamente."):L(lang,"Tap CONNECT — automatic, nothing to type.","Toca CONECTAR — automático, nada que escribir.")}</small></div><ChevronRight size={17}/></div><footer><span><MapPin size={13}/> {L(lang,"More locations as servers are added","Más ubicaciones al añadir servidores")}</span><span><Activity size={13}/> {connected?L(lang,"tunnel up","túnel activo"):L(lang,"not connected","no conectado")}</span></footer></button>
 <section className="privacy"><div><LockKeyhole size={18}/></div><span><b>{L(lang,"Kill switch","Interruptor de corte")}</b><small>{killActive?L(lang,"Policy active on this PC.","Política activa en esta PC."):killOptIn?L(lang,"Experimental opt-in ON — applies on next WireGuard connect. Not proven leak-proof yet.","Opt-in experimental ENCENDIDO — aplica en la próxima conexión WireGuard. Aún no probado a prueba de fugas."):L(lang,"OFF. Experimental — turn it on in Security if you want it.","APAGADO. Experimental — enciéndelo en Seguridad si lo quieres.")}</small></span><em>{killActive?"ON":killOptIn?"OPT-IN":"OFF"}</em></section>
 <section className="privacy"><div><Activity size={18}/></div><span><b>{L(lang,"Tunnel traffic","Tráfico del túnel")}</b><small>{connected?`↓ ${(traffic.rx/1048576).toFixed(2)} MB · ↑ ${(traffic.tx/1048576).toFixed(2)} MB${traffic.hs?" · "+L(lang,"handshake ","handshake ")+new Date(traffic.hs).toLocaleTimeString():""}`:L(lang,"Real bytes from the WireGuard handshake — nothing faked.","Bytes reales del handshake WireGuard — nada falso.")}</small></span><em>{connected?"LIVE":"—"}</em></section>
 <SpeedPanel lang={lang} connected={connected} traffic={traffic}/>
 {notice&&<div className="module-foot" role="status">{notice}</div>}
 {advanced&&<StatsIpPanel/>}</>}
 {page==="Locations"&&<><LocationsPicker lang={lang} connected={connected} favorites={favorites} recents={recents} onToggleFavorite={(id)=>setFavorites(f=>toggleFavorite(f,id))} onPick={(r)=>{setSelected(r.city+", "+r.country);setRecents(x=>pushRecent(x,r.id));setPage("Overview");if(!connected)void toggleConnection();}}/><section className="module"><div className="module-title"><div><h2>{L(lang,"Wicked servers","Servidores Wicked")}</h2><p>{L(lang,"Real servers you can actually connect to. One today — more as they are added.","Servidores reales a los que sí puedes conectar. Uno hoy — más al añadirlos.")}</p></div><span className="data-tag">{L(lang,"REAL","REAL")}</span></div>
 <div className="location-row"><div className="country-flag">US</div><div className="location-name"><b>{L(lang,"United States — automatic","Estados Unidos — automático")}</b><small>{L(lang,"Your IONOS Wicked server · WireGuard · automatic","Tu servidor Wicked en IONOS · WireGuard · automático")}</small></div><div className="latency"><Gauge size={14}/>—</div><div className="load-cell"><small>{connected?L(lang,"connected","conectado"):L(lang,"ready","listo")}</small></div><button className="select-btn" onClick={()=>{setPage("Overview");if(!connected)openSheet();}}>{connected?t(lang,"connected"):t(lang,"connect")}</button></div>
 {realLocations.map(x=><div className="location-row" key={x.id}><div className="country-flag">{x.code}</div><div className="location-name"><b>{x.city}</b><small>{x.country} · {x.kind}</small></div><div className="latency"><Gauge size={14}/>{x.latency} ms</div><div className="load-cell"><div className="load-track"><i style={{width:x.load+"%"}}/></div><small>{x.load}%</small></div><button className="select-btn" onClick={()=>selectLocation(x)}>{t(lang,"select")}</button></div>)}
 <div className="module-foot"><AlertTriangle size={14}/> {L(lang,"Sample cities cannot tunnel, so they are not shown here. Turn on Advanced mode to see the full catalog.","Las ciudades de muestra no pueden conectar, por eso no se muestran aquí. Activa el modo Avanzado para ver el catálogo completo.")}</div></section>
 <IpMapPanel lang={lang} phase={phase} simpleActive={simpleActive} locations={advanced?locations:realLocations} selected={selected} onSelect={selectLocation} simple={!advanced}/>
 {advanced&&<><section className="module"><div className="module-toolbar"><div className="searchbox"><Search size={16}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder={t(lang,"search")}/></div><select value={region} onChange={e=>setRegion(e.target.value)}><option>All regions</option><option>Americas</option><option>Europe</option><option>Asia Pacific</option></select><button className="outline" style={{width:"auto",marginTop:0}} aria-pressed={favOnly} onClick={()=>setFavOnly(v=>!v)}><Star size={12}/> {t(lang,"favoritesOnly")}</button><span className="data-tag">SAMPLE DIRECTORY</span></div>{(favorites.length>0||recents.length>0)&&<div style={{display:"flex",gap:8,flexWrap:"wrap",marginBottom:12}}>{favorites.map(id=>locations.find(x=>x.id===id)).filter(Boolean).map((x:any)=><button key={"fav-"+x.id} className="outline" onClick={()=>selectLocation(x)}><Star size={12}/> {x.city}</button>)}{recents.filter(id=>!favorites.includes(id)).map(id=>locations.find(x=>x.id===id)).filter(Boolean).map((x:any)=><button key={"rec-"+x.id} className="outline" onClick={()=>selectLocation(x)}><Clock3 size={12}/> {x.city}</button>)}</div>}<div className="table-head"><span>LOCATION</span><span>LATENCY</span><span>SERVER LOAD</span><span>ACTION</span></div>{filtered.map(x=><div className="location-row" key={x.code+"-"+x.city}><div className="country-flag">{x.code}</div><div className="location-name"><b>{x.city} <button className="icon-btn" title={favorites.includes(x.id)?"Remove favorite":"Add favorite"} aria-pressed={favorites.includes(x.id)} aria-label={(favorites.includes(x.id)?"Remove favorite ":"Add favorite ")+x.city} onClick={()=>setFavorites(f=>toggleFavorite(f,x.id))}><Star size={13} fill={favorites.includes(x.id)?"currentColor":"none"}/></button></b><small>{x.country} · {x.kind}{x.sample?" · SAMPLE":""}</small></div><div className="latency"><Gauge size={14}/>{x.latency} ms</div><div className="load-cell"><div className="load-track"><i style={{width:x.load+"%"}}/></div><small>{x.load}%</small></div><button className="select-btn" onClick={()=>selectLocation(x)} aria-label={"Select "+x.city+", "+x.country}>{t(lang,"select")}</button></div>)}{filtered.length===0&&<div className="empty">No locations match that search.</div>}</section><LocationMap locations={locations} lang={lang} onSelect={selectLocation}/></>}</>}
 {page==="Security"&&<><section className="module"><div className="module-title"><div><h2>{t(lang,"protection")}</h2><p>{L(lang,"Proven, experimental, or preference-only — nothing claimed active without proof.","Probado, experimental o solo preferencia — nada se afirma activo sin prueba.")}</p></div><span className="status-pill">HONEST STATUS</span></div>
 <div className="setting-row"><div><b>{L(lang,"Kill switch (experimental)","Interruptor de corte (experimental)")}</b><small>{killActive?L(lang,"Policy is active right now on this PC.","La política está activa ahora en esta PC."):L(lang,"OFF by default. When ON, the WFP policy installs before the next WireGuard tunnel and is read back. Leak-proof claim still needs the Windows proof harness PASS — keep Mullvad until then.","APAGADO por defecto. Al encenderlo, la política WFP se instala antes del próximo túnel WireGuard y se verifica. La prueba en Windows aún falta — mantén Mullvad hasta entonces.")}</small></div><button className={killOptIn?"switch-control on":"switch-control"} aria-pressed={killOptIn} aria-label="Toggle kill switch opt-in" onClick={()=>{const v=!killOptIn;setKillOptIn(v);try{localStorage.setItem("wicked.killSwitchOptIn",v?"1":"0");}catch{}}}><i/></button></div>
 {[["DNS & IPv6 leak protection","Generated configs are full-tunnel with DNS inside and IPv6 covered; leak audit refuses unsafe configs.",Wifi,"IN CONFIG"],["Automatic reconnect","OFF by default; reconnects only after a verified tunnel faults, with backoff.",RefreshCw,"OPT-IN"],["Secure DNS","DoH fallback order + DNSCrypt stamp validation; tunnel DNS wins while connected.",ShieldCheck,"AVAILABLE"],["Tracker & malware blocking","DNS blocklist preferences only — not enforced in the tunnel yet.",Eye,"PREFERENCE ONLY"]].map(([title,desc,Icon,status]:any)=><div className="security-card" key={title}><Icon size={19}/><div><b>{title}</b><small>{desc}</small></div><span>{status}</span></div>)}
 <button className="outline" onClick={async()=>{try{const r:any=await (window.wickedDesktop as any)?.killSwitchRemove?.();setNotice(r?.success?L(lang,"Kill-switch policy removed and verified.","Política de corte eliminada y verificada."):plainError(r?.errorCode,lang));}catch{setNotice(plainError("SERVICE_UNAVAILABLE",lang));}}}>{L(lang,"Remove kill-switch policy (recovery)","Eliminar política de corte (recuperación)")}</button>
 {notice&&<div className="module-foot" role="status">{notice}</div>}</section>
 <div className="module-foot"><AlertTriangle size={14}/> {L(lang,"Trust only what is proven: connect, watch the IP pin move to your server, run the self-test in Advanced. Keep Mullvad until the benchmark passes on this PC.","Confía solo en lo probado: conecta, mira el pin moverse a tu servidor, corre la autoprueba en Avanzado. Mantén Mullvad hasta que la prueba pase en esta PC.")}</div>
 <LeakCheckPanel lang={lang} connected={connected}/><SplitTunnelPanel lang={lang}/>{advanced&&<><LeakSpeedPanel/><ToolsPanel lang={lang}/></>}<Round2Panel lang={lang}/></>}
 {page==="Settings"&&<section className="module"><div className="module-title"><div><h2>{t(lang,"preferences")}</h2><p>{L(lang,"Saved on this PC. Launch-on-startup and notifications are wired to Windows (OFF by default). Diagnostics are never sent.","Guardado en esta PC. Inicio con Windows y notificaciones están conectados (APAGADOS por defecto). Nunca se envían diagnósticos.")}</p></div><span className="data-tag">v0.8.10</span></div>
 <div className="setting-row"><div><b>{L(lang,"Wicked account","Cuenta Wicked")}</b><small>{accountSaved?L(lang,"Saved securely on this PC — CONNECT is automatic. The number is never shown.","Guardada de forma segura en esta PC — CONECTAR es automático. El número nunca se muestra."):L(lang,"Not saved yet. Tap CONNECT on Overview and one is created automatically.","Aún no guardada. Toca CONECTAR en Resumen y se crea automáticamente.")}</small></div><button className="outline" style={{width:"auto",marginTop:0}} onClick={()=>{setPage("Overview");if(!connected)openSheet();}}>{accountSaved?L(lang,"Reconnect","Reconectar"):L(lang,"Set up","Configurar")}</button></div>
 <div className="setting-row"><div><b>{L(lang,"Saved tunnel","Túnel guardado")}</b><small>{savedKind!=="none"?`${savedKind} — ${L(lang,"CONNECT uses it automatically.","CONECTAR lo usa automáticamente.")}`:L(lang,"None saved yet.","Ninguno guardado aún.")}</small></div>{savedKind!=="none"&&<button className="outline" style={{width:"auto",marginTop:0}} onClick={()=>void forgetAll()}>{L(lang,"Forget","Olvidar")}</button>}</div>
 {[["Start with Windows","OFF by default. Opens Wicked VPN when you sign in to Windows. This alone does not connect.","launch"],["Auto-connect on app start","OFF by default. When the app opens, connect once to your Wicked server automatically. Needs one manual CONNECT first. Manual DISCONNECT stops it for that session.","autoConnect"],["Start minimized","OFF by default. With Start with Windows ON, Wicked opens minimized instead of full screen.","startMinimized"],["Automatic reconnect","OFF by default. Reconnect once after a tunnel fault or when your network comes back. Manual DISCONNECT always wins.","reconnect"],["Desktop notifications","Show connection notifications.","notifications"],["Share anonymous diagnostics","Preference only — no diagnostics are sent in this build, on or off.","telemetry"]].map(([title,desc,key]:any)=><div className="setting-row" key={key}><div><b>{title}</b><small>{desc}</small></div><button className={settings[key as keyof typeof settings]?"switch-control on":"switch-control"} onClick={()=>toggleSetting(key)} aria-label={"Toggle "+title} aria-pressed={Boolean(settings[key as keyof typeof settings])}><i/></button></div>)}
 <UpdateSettingsRow lang={lang} status={updateStatus} autoCheck={settings.updateCheck} onToggle={()=>setSettings(s=>({...s,updateCheck:!s.updateCheck}))}/><div className="setting-row"><div><b>{t(lang,"appearance")}</b><small>Choose the application color theme.</small></div><select value={settings.theme} aria-label={t(lang,"appearance")} onChange={e=>setSettings(s=>({...s,theme:sanitizeTheme(e.target.value)}))}>{THEMES.map(x=><option key={x}>{x}</option>)}</select></div>
 <div className="setting-row"><div><b>{L(lang,"Animations & VFX","Animaciones y efectos")}</b><small>{L(lang,"Glass shine, map arc/pulse and connect sequence. Your system reduced-motion setting always wins.","Brillo de cristal, arco/pulso del mapa y secuencia de conexión. El ajuste de movimiento reducido del sistema siempre manda.")}</small></div><button className={settings.motion?"switch-control on":"switch-control"} aria-pressed={settings.motion} aria-label="Toggle animations" onClick={()=>setSettings(s=>({...s,motion:!s.motion}))}><i/></button></div>
 <div className="setting-row"><div><b>Language / Idioma</b><small>English / Español</small></div><select value={lang} aria-label="Language / Idioma" onChange={e=>setSettings(s=>({...s,language:sanitizeLang(e.target.value)}))}><option value="en">English</option><option value="es">Español</option></select></div>
 <div className="setting-row"><div><b>{L(lang,"Advanced mode","Modo avanzado")}</b><small>{L(lang,"Catalogs, methods, diagnostics and every tool. OFF keeps the app simple.","Catálogos, métodos, diagnósticos y todas las herramientas. APAGADO mantiene la app simple.")}</small></div><button className={advanced?"switch-control on":"switch-control"} aria-pressed={advanced} aria-label="Toggle advanced mode" onClick={()=>setAdvanced(v=>!v)}><i/></button></div>
 <button className="outline" onClick={()=>setShowOnboarding(true)}>{L(lang,"Replay onboarding","Repetir introducción")}</button>
 <button className="outline" onClick={()=>setShowShortcuts(true)}>{t(lang,"shortcuts")} (?)</button>
 {notice&&<div className="module-foot" role="status">{notice}</div>}
 <div className="advanced-settings"><b>{L(lang,"Build information","Información de versión")}</b><small>Wicked VPN 0.8.10 · real Wicked server (IONOS, WireGuard) · bundled Tor + engines · experimental kill-switch opt-in (OFF default)</small><small>{L(lang,"Service: ","Servicio: ")}{statusLabel} · {L(lang,"Saved tunnel: ","Túnel guardado: ")}{savedKind}</small></div></section>}
 {page==="Advanced"&&advanced&&<><ConnectionOptionsPanel lang={lang}/><section className="module"><div className="module-title"><div><h2>{t(lang,"proxyProfiles")}</h2><p>Profile metadata is saved locally. No traffic is routed through them; do not store secrets here.</p></div><span className="data-tag">LOCAL PROFILE MANAGER</span></div>{profiles.length===0?<div className="empty-state"><Network size={27}/><b>No proxy profiles yet</b><span>Add a proxy endpoint below.</span></div>:profiles.map(p=><div className="proxy-row" key={p.id}><div className="proxy-icon"><Network size={17}/></div><div className="proxy-details"><b>{p.name}</b><small>{p.type} · {p.host}:{p.port}</small></div><span className="profile-state">SAVED LOCALLY</span><button className="icon-btn" title="Remove profile" onClick={()=>setProfiles(v=>v.filter(x=>x.id!==p.id))}><Trash2 size={15}/></button></div>)}
 <div className="form-grid"><label>PROFILE NAME<input value={proxyName} onChange={e=>setProxyName(e.target.value)} placeholder="My proxy"/></label><label>PROTOCOL<select value={proxyType} onChange={e=>setProxyType(e.target.value)}>{["SOCKS5","SOCKS5h","SOCKS4a","HTTP","HTTPS CONNECT","Shadowsocks","VLESS","VMess","Trojan","Hysteria2","TUIC"].map(x=><option key={x}>{x}</option>)}</select></label><label>HOST / IP<input value={proxyHost} onChange={e=>setProxyHost(e.target.value)} placeholder="proxy.example.com"/></label><label>PORT<input value={proxyPort} onChange={e=>setProxyPort(e.target.value)} inputMode="numeric" placeholder="1080"/></label></div>{proxyError&&<div className="module-foot"><AlertTriangle size={14}/> {proxyError}</div>}<button className="primary-action" onClick={addProxy}><Plus size={15}/> Save profile</button></section>
 <FreeConnectPanel lang={lang} onGoSettings={()=>setPage("Settings")}/><OwnLocationsPanel lang={lang}/><GamingPanel lang={lang}/><SetupPanel lang={lang}/><GapsPanel lang={lang}/><SessionPanel lang={lang}/><AuditPanel lang={lang}/><MilestonePanel lang={lang}/><MissingPanel lang={lang} locations={locations}/><MobileAuditPanel lang={lang}/><CategoriesPanel lang={lang} locations={locations}/><Methods2Panel lang={lang}/><Methods3Panel lang={lang}/><Methods4Panel lang={lang}/><Methods5Panel lang={lang}/><ServerSetupPanel lang={lang}/><Methods6Panel lang={lang}/><LayersPanel lang={lang}/><BackupPanel lang={lang}/><FreeRoutesPanel lang={lang}/><TunnelPanel lang={lang}/><SupportPanel/><NetworkPanel lang={lang}/><MethodsPanel lang={lang}/><Enhance5Panel lang={lang}/><Enhance4Panel lang={lang}/><AccountPaymentPanel lang={lang}/><SettingsToolsPanel/><DdnsPanel/><HomeServerPanel/><VpnControls/><AutomationPanel phase={phase} selectedLocationId={selectedId} favoritesCount={favorites.length} recentsCount={recents.length} directoryCount={locations.length} onDirectoryVerified={applyVerifiedDirectory}/></>}
 <div className="disclaimer"><ShieldCheck size={14}/> {connected?L(lang,"CONNECTED — verify the map pin is on your server.","CONECTADO — verifica que el pin esté en tu servidor."):t(lang,"disclaimer")} · Wicked VPN v0.8.10</div>
 </div>{showOnboarding&&<OnboardingWizard lang={lang} onClose={()=>setShowOnboarding(false)}/>}{showShortcuts&&<ShortcutsDialog lang={lang} onClose={()=>setShowShortcuts(false)}/>}</main></div>
}
