import { useState } from "react";
import { selfTest, exportSettings, importSettings, RELEASE_LEDGER, STILL_NEEDED, t050 } from "../lib/milestone";
export default function MilestonePanel({lang}:{lang:string}){
 const [result,setResult]=useState<any>(null); const [msg,setMsg]=useState("");
 const run=()=>setResult(selfTest({rendered:true}));
 const backup=()=>{const blob=new Blob([JSON.stringify(exportSettings(JSON.parse(localStorage.getItem("wicked.preferences")||"{}")),null,2)],{type:"application/json"});
  const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download="wicked-vpn-settings.json";a.click();};
 const restore=(f:File)=>f.text().then(t=>{try{const r=importSettings(JSON.parse(t));
  if(r.ok){localStorage.setItem("wicked.preferences",JSON.stringify(r.settings));setMsg(r.note+" Reload the app to apply.");}else setMsg(r.error||"");}catch{setMsg("Invalid backup file.");}});
 return <section className="module"><div className="module-title"><div>
  <h2>{t050(lang,"title")}</h2><p>Self-test counts only measured checks. Backup strips secrets.</p></div>
  <span className="data-tag">v0.5.1</span></div>
  <button className="outline" onClick={run}>Run self-test</button>
  <button className="outline" onClick={backup}>Export settings backup</button>
  <label className="outline">Import backup<input type="file" accept=".json" hidden
   onChange={e=>e.target.files?.[0]&&restore(e.target.files[0])}/></label>
  {msg&&<p>{msg}</p>}
  {result&&<div><b>{result.verdict} — {result.passed}/{result.total}</b>
   {result.checks.map((c:any)=><div key={c.id}>{c.ok?"✅":"⬜"} {c.label}</div>)}
   <small>{result.note}</small></div>}
  <h3>Release ledger</h3>{RELEASE_LEDGER.map(x=><div key={x.v}><b>{x.v}</b> — {x.what}</div>)}
  <h3>Still needed (not code)</h3>{STILL_NEEDED.map(x=><div key={x}>• {x}</div>)}
 </section>;}
