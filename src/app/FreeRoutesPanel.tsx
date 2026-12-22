import { useMemo, useState } from "react";
import { Gift, ShieldAlert } from "lucide-react";
import type { Lang } from "../lib/enhance2";
import { FREE_ROUTES, FREE_ROUTES_NOTE, recommendFreeRoutes, classifyImportedConfig,
  t8, type FreeGoal } from "../lib/freeroutes";

export function FreeRoutesPanel({ lang }: { lang: Lang }) {
  const [goal, setGoal] = useState<FreeGoal>("replace-paid");
  const [text, setText] = useState("");
  const [fname, setFname] = useState("");
  const recs = useMemo(() => recommendFreeRoutes(goal), [goal]);
  const result = useMemo(() => text.trim() ? classifyImportedConfig(text, fname) : null, [text, fname]);

  return <section className="panel" aria-label={t8(lang, "title")}>
    <h2><Gift size={16}/> {t8(lang, "title")}</h2>
    <p className="muted">{FREE_ROUTES_NOTE}</p>
    <label>{t8(lang, "goal")}{" "}
      <select value={goal} onChange={e => setGoal(e.target.value as FreeGoal)}>
        <option value="replace-paid">Replace my paid VPN free</option>
        <option value="no-card">No card</option>
        <option value="sell">Sell access</option>
        <option value="many-locations">Many locations</option>
      </select></label>
    <ol>{recs.map(({ route, why }) => <li key={route.id}>
      <b>{route.name}</b> — {why}<br/>
      <span className="muted">{route.cost} · card: {route.cardRequired ? "yes" : "no"} ·{" "}
        {route.sellable ? t8(lang, "sellable") : t8(lang, "notSellable")}
        {route.tunnelsToday ? ` · ${t8(lang, "tunnels")}` : ""}</span><br/>
      <span>{route.how}</span><br/>
      <span className="muted">{route.limits}</span><br/>
      <span className="muted"><ShieldAlert size={12}/> {route.tosNote}</span>{" "}
      <a href={route.url} target="_blank" rel="noreferrer">Official page ↗</a>
    </li>)}</ol>
    <details><summary>All {FREE_ROUTES.length} free routes</summary>
      <ul>{FREE_ROUTES.map(r => <li key={r.id}><b>{r.name}</b> — {r.locations}. {r.limits}</li>)}</ul>
    </details>
    <h3>{t8(lang, "import")}</h3>
    <p className="muted">Paste a WireGuard .conf (e.g. Proton Free), OpenVPN .ovpn, Outline ss:// or Amnezia vpn://
      key <b>you obtained from your own account/server</b>. Secrets are redacted and not stored by this panel.
      Wicked never scrapes server lists or shares free accounts.</p>
    <input type="file" accept=".conf,.ovpn,.txt" aria-label="Config file"
      onChange={async e => { const f = e.target.files?.[0]; if (!f) return;
        setFname(f.name); setText(await f.text()); }}/>
    <textarea value={text} onChange={e => setText(e.target.value)} rows={6}
      placeholder="[Interface] … / client … / ss://… / vpn://…" style={{ width: "100%" }}/>
    {result && <div role="status">
      <p>{result.ok ? "✅" : "⛔"} {result.summary}</p>
      {result.warnings.map(w => <p key={w} className="muted">⚠️ {w}</p>)}
      {result.ok && result.kind === "wireguard" &&
        <p className="muted">Next: connect it via Settings → own/home tunnel import. Then check IP on Overview — pin should move.</p>}
    </div>}
  </section>;
}
