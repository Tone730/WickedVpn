import { useMemo, useState } from "react";
import { LifeBuoy, ShieldAlert } from "lucide-react";
import type { Lang } from "../lib/enhance2";
import { BACKUP_ROUTES, DEFAULT_FALLBACK, backupChainTemplate, decideFallback,
  dohFallbackOrder, rankBackups, rankWanLinks, t9 } from "../lib/backup";

export function BackupPanel({ lang }: { lang: Lang }) {
  const [auto, setAuto] = useState(DEFAULT_FALLBACK.autoSwitch);
  const [doh, setDoh] = useState("quad9");
  const chain = useMemo(() => rankBackups(backupChainTemplate()), []);
  const decision = useMemo(() => decideFallback("wicked-own", backupChainTemplate(),
    { ...DEFAULT_FALLBACK, autoSwitch: auto }, 0, null), [auto]);
  const wan = useMemo(() => rankWanLinks([
    { id: "eth", name: "Ethernet", kind: "ethernet", up: true, latencyMs: null, downMbps: null, metered: false },
    { id: "wifi", name: "Wi-Fi", kind: "wifi", up: true, latencyMs: null, downMbps: null, metered: false },
    { id: "hotspot", name: "Phone hotspot", kind: "hotspot", up: false, latencyMs: null, downMbps: null, metered: true },
  ]), []);
  return <section className="panel" aria-label={t9(lang, "title")}>
    <h2><LifeBuoy size={16}/> {t9(lang, "title")}</h2>
    <p className="muted">If your main tunnel drops, Wicked can fall back to a backup config you
      imported (Proton/hide.me/Windscribe free, own account only — never resold). Quality is scored
      from real latency/jitter/loss/handshake — no measurements, no fake score.</p>
    <label><input type="checkbox" checked={auto} onChange={e => setAuto(e.target.checked)}/>
      {" "}{t9(lang, "auto")} <span className="muted">({t9(lang, "off")})</span></label>
    <p role="status" className="muted">{decision.reason}</p>
    <h3>{t9(lang, "chain")}</h3>
    <ol>{chain.map(c => <li key={c.id}><b>{c.name}</b> — {c.method} ·{" "}
      {t9(lang, "quality")}: {c.qualityScore.grade}
      {c.qualityScore.grade !== "unknown" ? ` (${c.qualityScore.score}/100)` : ""}<br/>
      <span className="muted">{c.note}{c.coolingDown ? " · cooling down after failure" : ""}</span></li>)}</ol>
    <h3>{t9(lang, "wan")}</h3>
    <ul>{wan.map(w => <li key={w.id}><b>{w.name}</b> — {w.up ? w.reason : "down"}</li>)}</ul>
    <h3>{t9(lang, "doh")}</h3>
    <label>Primary{" "}<select value={doh} onChange={e => setDoh(e.target.value)}>
      {dohFallbackOrder(doh).map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
    </select></label>
    <ol>{dohFallbackOrder(doh).map(d => <li key={d.id}><b>{d.name}</b> — {d.url}<br/>
      <span className="muted">{d.noLogClaim}. DoH provider sees your DNS queries; tunnel DNS stays first choice.</span></li>)}</ol>
    <details><summary>{t9(lang, "routes")} ({BACKUP_ROUTES.length})</summary>
      <ul>{BACKUP_ROUTES.map(r => <li key={r.id}><b>{r.name}</b> — {r.cost}
        {r.tunnelsToday ? " · tunnels in Wicked" : " · official app / guide"}
        {r.sellable ? " · sellable on your server" : " · own use only"}<br/>
        <span>{r.how}</span><br/>
        <span className="muted"><ShieldAlert size={12}/> {r.limits}</span>{" "}
        <a href={r.url} target="_blank" rel="noreferrer">Official page ↗</a></li>)}</ul>
    </details>
  </section>;
}
