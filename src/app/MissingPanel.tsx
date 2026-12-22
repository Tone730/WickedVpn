import { useState } from "react";
import { Zap, Search, Gauge, History } from "lucide-react";
import { quickConnect, searchServers, quotaWarning, trayActions, formatBytes, t049 } from "../lib/missing";
// v0.4.9 everyday pieces. Quick-connect never picks a sample location;
// history is local, capped, IP-free. Automation OFF by default.
export default function MissingPanel({lang,locations=[]}:{lang:string;locations?:any[]}){
 const [q,setQ]=useState(""); const [out,setOut]=useState("");
 const qc=quickConnect(locations); const found=searchServers(locations,q,{});
 const quota=quotaWarning(0,null);
 return <section className="module"><div className="module-title"><div>
  <h2><Zap size={17}/> {t049(lang,"title")}</h2>
  <p>One-tap best real server, search/filter, data-quota warnings, local IP-free history, tray quick actions.</p></div>
  <span className="data-tag">v0.4.9</span></div>
  <div className="setting-row"><span><b>Quick connect:</b> {qc.pick?`${qc.pick.city||qc.pick.id} (score ${qc.score})`:"no real server yet"}<br/><small>{qc.note}</small></span>
   <button className="outline" onClick={()=>setOut(qc.pick?"Connect via Tunnel panel to "+(qc.pick.city||qc.pick.id)+" — handshake + IP check prove it.":"No real Wicked server yet, so quick-connect has nothing honest to pick. Use Connect on Overview — 28 free tunnels (Proton/Windscribe/hide.me config, Tor, WARP, home server…) are clickable there.")}>Pick</button></div>
  <h3><Search size={15}/> Search servers</h3>
  <input value={q} onChange={e=>setQ(e.target.value)} placeholder="City or country" aria-label="Search servers"/>
  <p><small>{found.length} match(es){found.some((l:any)=>l.sample)?" — samples labeled, never faked as real":""}. Sorted by latency.</small></p>
  <h3><Gauge size={15}/> Data quota</h3>
  <p><small>{quota.level}: {quota.note} Example 10 GB plan warns at {formatBytes(7.5e9)}.</small></p>
  <h3><History size={15}/> History + tray</h3>
  <p><small>Local history capped at 50, no IPs/account numbers stored, clearable in diagnostics. Tray: {trayActions(false).map(a=>a.label).join(" · ")}.</small></p>
  {out&&<pre className="code-block">{out}</pre>}
 </section>;}
