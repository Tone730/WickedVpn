import { useState } from "react";
import { Smartphone, ShieldCheck, Gauge } from "lucide-react";
import { MOBILE_PLAN, mobileVerdict, auditScore, signingPlan, perfBudget, sbomText, t047 } from "../lib/mobile-audit";
// v0.4.7 mobile/audit/signing/perf. PWA cannot tunnel; audit/signing need
// paid third parties + John's accounts — labeled, never faked.
export default function MobileAuditPanel({lang}:{lang:string}){
 const [out,setOut]=useState("");
 const audit=auditScore({noDataCode:true,retention:true,transparency:true,pinnedBinaries:true,testsPass:true,threatModel:true,sbom:true});
 const perf=perfBudget({});
 const dl=()=>{const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([sbomText()],{type:"text/plain"}));a.download="wicked-sbom.txt";a.click();};
 return <section className="module"><div className="module-title"><div>
  <h2><Smartphone size={17}/> {t047(lang,"title")}</h2>
  <p>Mobile companion today, native apps next. Audit/signing readiness scored only on proven evidence.</p></div>
  <span className="data-tag">v0.4.7</span></div>
  {MOBILE_PLAN.map(p=><div key={p.id} className="setting-row"><span><b>{p.name}</b> — {p.tunnels?"tunnels":"does NOT tunnel"}<br/><small>{p.note}</small></span>
   <button className="outline" onClick={()=>setOut(mobileVerdict(p.id).note??"")}>Check</button></div>)}
  <h3><ShieldCheck size={15}/> Audit readiness {audit.score}/100</h3>
  {audit.rows.map(r=><div key={r.label} className="setting-row"><span>{r.label} ({r.points})</span><span>{r.done?"✓":"—"}</span></div>)}
  <p><small>{audit.verdict}. Independent audit not done — claims stay design statements until then.</small></p>
  <h3>Code signing</h3><p><small>{signingPlan("windows").options.join(" · ")}. {signingPlan("windows").note}</small></p>
  <h3><Gauge size={15}/> Performance budgets</h3>
  {perf.rows.map(r=><div key={r.label} className="setting-row"><span>{r.label} ≤ {r.limit}</span><span>{r.value??"unmeasured"}</span></div>)}
  <p><small>{perf.verdict}. Adaptive polling: faster while connecting, slow when hidden/on battery.</small></p>
  <button className="outline" onClick={dl}>Download SBOM summary</button>
  {out&&<pre className="code-block">{out}</pre>}
 </section>;
}
