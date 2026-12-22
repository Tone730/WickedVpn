import { CODE_COMPLETE, REAL_WORLD_BLOCKERS, auditSummary, t051 } from "../lib/audit";
export default function AuditPanel({ lang }: { lang: string }) {
  const s = auditSummary();
  return <section className="module"><div className="module-title"><div>
    <h2>{t051(lang, "title")}</h2><p>{s.verdict}. {s.note}</p></div>
    <span className="data-tag">v{s.version}</span></div>
    <h3>{t051(lang, "done")} ({s.codeComplete})</h3>
    {CODE_COMPLETE.map(x => <div key={x.area}>✅ <b>{x.area}</b> — {x.what} <small>({x.where})</small></div>)}
    <h3>{t051(lang, "blockers")} ({s.realWorldBlockers})</h3>
    {REAL_WORLD_BLOCKERS.map(x => <div key={x}>⬜ {x}</div>)}
  </section>;
}
