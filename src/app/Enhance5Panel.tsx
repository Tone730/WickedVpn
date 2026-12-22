import { useMemo, useState } from "react";
import { ShieldCheck, Split, Waves, KeyRound, ClipboardCheck, EyeOff, Smartphone } from "lucide-react";
import type { Lang } from "../lib/enhance2";
import { KS_HARNESS_STEPS, ksVerdict, ksProofExport, splitTunnelPlan, sanitizeExePath, DAITA_PROFILES, daitaOverhead, pskRotation, AUDIT_ITEMS, RAMONLY_ITEMS, readinessScore, ANON_PAYMENTS, PWA_NOTE, t5, type KsResult, type SplitMode, type DaitaProfile } from "../lib/enhance5";

export function Enhance5Panel({ lang }: { lang: Lang }) {
  const [ks, setKs] = useState<Record<string, KsResult>>({});
  const gated = true; // kill switch stays gated until Windows-proven
  const verdict = ksVerdict(ks, gated);
  const [mode, setMode] = useState<SplitMode>("exclude");
  const [apps, setApps] = useState("C:\\Program Files\\Browser\\browser.exe");
  const plan = useMemo(() => splitTunnelPlan(mode, apps.split("\n")), [mode, apps]);
  const [daita, setDaita] = useState<DaitaProfile>("light");
  const overhead = daitaOverhead(800, 100, daita);
  const [lastPsk, setLastPsk] = useState<string | null>(null);
  const psk = pskRotation(lastPsk);
  const [done, setDone] = useState<string[]>([]);
  const audit = readinessScore(AUDIT_ITEMS, done), ram = readinessScore(RAMONLY_ITEMS, done);
  const toggle = (i: string) => setDone(d => d.includes(i) ? d.filter(x => x !== i) : [...d, i]);
  const downloadProof = () => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([ksProofExport(ks, gated)], { type: "application/json" })); a.download = "wicked-killswitch-proof.json"; a.click(); };
  return <section className="module"><div className="module-title"><div><h2>{t5(lang, "title")}</h2><p>Proof before claims — gated features cannot fake-pass.</p></div><span className="data-tag">v0.2.7</span></div>
    <h3><ShieldCheck size={16}/> {t5(lang, "ks")}</h3>
    {KS_HARNESS_STEPS.map(s => <div className="setting-row" key={s.id}><div><b>{s.label}</b><small>Expect: {s.expect}</small></div>
      <select aria-label={s.id} value={ks[s.id] ?? "untested"} onChange={e => setKs({ ...ks, [s.id]: e.target.value as KsResult })}><option>untested</option><option>pass</option><option>fail</option></select></div>)}
    <p><b>{verdict.verdict}</b> ({verdict.passed}/{verdict.total})</p><button className="outline" onClick={downloadProof}>Export proof JSON</button>
    <h3><Split size={16}/> {t5(lang, "split")}</h3>
    <select aria-label="Split mode" value={mode} onChange={e => setMode(e.target.value as SplitMode)}><option value="off">Off</option><option value="include">Only listed apps via VPN</option><option value="exclude">Listed apps bypass VPN</option></select>
    <textarea aria-label="App exe paths, one per line" value={apps} onChange={e => setApps(e.target.value)} rows={3} style={{ width: "100%" }} />
    <small>{plan.filters.length} WFP filters planned · {plan.note}</small>
    {apps.split("\n").filter(a => a.trim() && !sanitizeExePath(a)).map(a => <small key={a}>⚠ Invalid path ignored: {a}</small>)}
    <h3><Waves size={16}/> {t5(lang, "daita")}</h3>
    <select aria-label="DAITA profile" value={daita} onChange={e => setDaita(e.target.value as DaitaProfile)}>{Object.keys(DAITA_PROFILES).map(k => <option key={k}>{k}</option>)}</select>
    <p>Padded packet {overhead.paddedPacket}B · +{overhead.overheadPct}% · ~{overhead.totalMbps} Mbps at 100 pkt/s. {overhead.note}</p>
    <h3><KeyRound size={16}/> {t5(lang, "pq")}</h3>
    <p>{psk.note} {psk.due ? "Rotation due." : `${psk.hoursLeft}h left.`}</p>
    <button className="outline" onClick={() => setLastPsk(new Date().toISOString())}>Mark PSK rotated now</button>
    <h3><ClipboardCheck size={16}/> {t5(lang, "audit")}</h3>
    <p>Audit {audit.done}/{audit.total} ({audit.pct}%) · RAM-only {ram.done}/{ram.total} ({ram.pct}%)</p>
    {[...AUDIT_ITEMS, ...RAMONLY_ITEMS].map(i => <label key={i} style={{ display: "block" }}><input type="checkbox" checked={done.includes(i)} onChange={() => toggle(i)} /> {i}</label>)}
    <h3><EyeOff size={16}/> {t5(lang, "anon")}</h3>
    {ANON_PAYMENTS.map(p => <div className="setting-row" key={p.method}><div><b>{p.method}</b><small>{p.anonymity} — {p.tradeoff}</small></div></div>)}
    <h3><Smartphone size={16}/> Mobile companion PWA</h3><p>{PWA_NOTE}</p>
  </section>;
}
