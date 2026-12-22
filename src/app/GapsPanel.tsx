import { useState } from "react";
import { ShieldAlert, FileDown, Gauge, Server } from "lucide-react";
import { checkKillSwitchOptIn, KILL_SWITCH_RECOVERY, buildDiagnostics, scoreBenchmark, provisionPlan, GAPS_REMAINING, tGaps } from "../lib/gaps";

// v0.4.6: kill-switch opt-in + recovery, diagnostics export, benchmark
// automation, provisioning plan. Automation OFF by default; nothing here
// claims proof that only John's PC / a real server can give.
export default function GapsPanel({ lang }: { lang: string }) {
  const [ks, setKs] = useState(false); const [consent, setConsent] = useState(false); const [recovery, setRecovery] = useState(false);
  const [msg, setMsg] = useState(""); const [host, setHost] = useState(""); const [domain, setDomain] = useState("");
  const [plan, setPlan] = useState(""); const [bench, setBench] = useState("");
  const ksCheck = checkKillSwitchOptIn(ks, consent, recovery);
  const saveKs = () => {
    if (!ksCheck.ok) { setMsg(ksCheck.error ?? ""); return; }
    try { localStorage.setItem("wicked.killSwitchOptIn", ksCheck.useKillSwitch ? "1" : "0"); } catch {}
    setMsg(ksCheck.note ?? "");
  };
  const removeKs = async () => {
    const d: any = (window as any).wickedDesktop;
    if (!d?.killSwitchRemove) { setMsg("Recovery needs the desktop app + service. Disconnect also removes the policy."); return; }
    const r = await d.killSwitchRemove();
    setMsg(r?.success ? `Kill-switch policy removed + verified (${r.detail ?? "gone"}).` : `Remove failed: ${r?.errorCode ?? "unknown"} — try Disconnect.`);
  };
  const exportDiag = async () => {
    const d: any = (window as any).wickedDesktop;
    let phase = "unknown", hs: number | null = null, ksActive = false, engines: string | null = null;
    try { const s = await d?.status?.(); phase = s?.status?.phase ?? phase; ksActive = !!s?.status?.killSwitchActive;
      if (s?.status?.lastHandshakeAt) hs = Math.max(0, Math.round((Date.now() - Date.parse(s.status.lastHandshakeAt)) / 1000)); } catch {}
    try { const e = await d?.enginesStatus?.(); engines = e?.detail ?? null; } catch {}
    let ipMoved: boolean | null = null;
    try { const raw = JSON.parse(localStorage.getItem("wicked.ipCheck") || "null"); ipMoved = raw?.before && raw?.after ? raw.before !== raw.after : null; } catch {}
    const text = buildDiagnostics({ platform: navigator.platform, phase, handshakeAgeSec: hs, killSwitchActive: ksActive, engines, ipMoved });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: "application/json" }));
    a.download = "wicked-install-proof.json"; a.click();
    setMsg("Diagnostics exported (redacted). Send that file to Muse — it says PASS or exactly what's missing.");
  };
  const runBench = async () => {
    const samples: number[] = [];
    for (let i = 0; i < 5; i++) {
      const t0 = performance.now();
      try { await fetch("https://ipapi.co/json/", { cache: "no-store" }); samples.push(performance.now() - t0); } catch { break; }
    }
    let ipHidden: boolean | null = null;
    try { const raw = JSON.parse(localStorage.getItem("wicked.ipCheck") || "null"); ipHidden = raw?.before && raw?.after ? raw.before !== raw.after : null; } catch {}
    const r = scoreBenchmark({ latencyMs: samples, ipHidden, killSwitchProven: false, locations: 0 });
    setBench(r.rows.map(x => `${x.label}: ${x.value} ${x.pass === null ? "?" : x.pass ? "✓" : "✗"}`).join("\n") + "\n" + r.verdict);
  };
  return <section className="module"><div className="module-title"><div>
    <h2><ShieldAlert size={17}/> {tGaps(lang, "title")}</h2>
    <p>Everything closable in code is wired. What remains needs your PC, a real server, or accounts — listed honestly below.</p></div>
    <span className="data-tag">v0.4.6</span></div>
    <h3>{tGaps(lang, "ks")}</h3>
    <label className="setting-row"><span>Enable experimental WFP kill switch on next WireGuard connect (OFF default)</span>
      <input type="checkbox" checked={ks} onChange={e => setKs(e.target.checked)} /></label>
    <label className="setting-row"><span>I understand it's unproven on my PC and blocks non-tunnel traffic if the tunnel drops.</span>
      <input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)} /></label>
    <label className="setting-row"><span>I know the recovery button below removes the block policy.</span>
      <input type="checkbox" checked={recovery} onChange={e => setRecovery(e.target.checked)} /></label>
    <p><small>{KILL_SWITCH_RECOVERY}</small></p>
    <button className="outline" onClick={saveKs}>Save kill-switch choice</button>{" "}
    <button className="outline" onClick={removeKs}>Remove kill-switch policy (recovery)</button>
    <h3><FileDown size={15}/> {tGaps(lang, "diag")}</h3>
    <button className="outline" onClick={exportDiag}>Export install-proof diagnostics</button>
    <h3><Gauge size={15}/> {tGaps(lang, "bench")}</h3>
    <button className="outline" onClick={runBench}>Run benchmark checks</button>
    {bench && <pre>{bench}</pre>}
    <h3><Server size={15}/> {tGaps(lang, "prov")}</h3>
    <input placeholder="Server public IP / hostname" value={host} onChange={e => setHost(e.target.value)} />{" "}
    <input placeholder="Domain (optional)" value={domain} onChange={e => setDomain(e.target.value)} />{" "}
    <button className="outline" onClick={() => setPlan(provisionPlan(host, domain))}>Build provisioning plan</button>
    {plan && <pre>{plan}</pre>}
    {msg && <p>{msg}</p>}
    <ul>{GAPS_REMAINING.map(g => <li key={g.id}><b>{g.owner}:</b> {g.need}</li>)}</ul>
  </section>;
}
