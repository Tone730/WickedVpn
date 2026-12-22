import { useState } from "react";
import { ShieldAlert, SlidersHorizontal, RefreshCw } from "lucide-react";
import { PROFILES, profileById, sessionGuard, updateDecision, t048 } from "../lib/session";
// v0.4.8 session guard/profiles/updates. Guard uses live inputs only;
// unknown is never shown as protected. Updates offer, never auto-install.
export default function SessionPanel({lang}:{lang:string}){
 const [out,setOut]=useState("");
 const demo=sessionGuard({connected:false});
 const upd=updateDecision("0.4.8","0.4.8");
 return <section className="module"><div className="module-title"><div>
  <h2><ShieldAlert size={17}/> {t048(lang,"title")}</h2>
  <p>Live session watch: leak = disconnect/block, stale handshake = reconnect, unproven = check. Never fake-protected.</p></div>
  <span className="data-tag">v0.4.8</span></div>
  <p><small>Guard now: <b>{demo.state}</b> — {demo.note}</small></p>
  <h3><SlidersHorizontal size={15}/> Connection profiles</h3>
  {PROFILES.map(p=><div key={p.id} className="setting-row"><span><b>{p.name}</b> — {p.method}, MTU {p.mtu}, keepalive {p.keepalive}s<br/><small>{p.note}</small></span>
   <button className="outline" onClick={()=>setOut(JSON.stringify(profileById(p.id),null,1))}>View</button></div>)}
  <h3><RefreshCw size={15}/> Updates</h3>
  <p><small>{upd.action}: {upd.note} Auto-update toggle stays OFF by default.</small></p>
  {out&&<pre className="code-block">{out}</pre>}
 </section>;
}
