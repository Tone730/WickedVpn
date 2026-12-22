import { useState } from "react";
import { ORIGINAL_VPNHOOD_AUDIT, PROOF_2026_12_22, SETUP_ROUTES, TS } from "../lib/serversetup";
import type { Lang } from "../lib/enhance2";

// v0.5.8: Get a server — every way. Pick route → exact steps → connect.
export function ServerSetupPanel({ lang }: { lang: Lang }) {
  const es = lang === "es";
  const [id, setId] = useState("free-import");
  const [msg, setMsg] = useState("");
  const r = SETUP_ROUTES.find(x => x.id === id)!;
  async function copy(text: string) {
    try { await navigator.clipboard.writeText(text); setMsg(es ? "Copiado." : "Copied."); }
    catch { setMsg(text); }
  }
  return <section className="module" aria-label={TS.title[es ? 1 : 0]}>
    <div className="module-title"><div><h2>{TS.title[es ? 1 : 0]} v0.5.8</h2>
      <p>{es ? "Elige una ruta y sigue los pasos exactos. Sin servidor aprovisionado no hay ubicación Wicked activa — estas son todas las formas de conseguir uno."
        : "Pick a route, follow exact steps. No provisioned server = no live Wicked location — these are every way to get one."}</p></div>
      <span className="data-tag">v0.5.8</span></div>
    <div className="setting-row"><div><b>{r.label}</b><small>{r.cost} · {r.needs}</small></div>
      <select aria-label="Setup route" value={id} onChange={e => setId(e.target.value)}>
        {SETUP_ROUTES.map(x => <option key={x.id} value={x.id}>{x.label}</option>)}</select></div>
    {r.steps.map((s, i) => <div className="setting-row" key={s}><div><small>{i + 1}. {s}</small></div></div>)}
    <div className="setting-row"><div><b>{es ? "Comando" : "Command"}</b><small>{r.command}</small></div>
      <button className="outline" onClick={() => copy(r.command)}>{es ? "Copiar" : "Copy"}</button></div>
    <div className="setting-row"><div><b>{es ? "Luego conectar" : "Then connect"}</b><small>{r.thenConnect}</small></div></div>
    <div className="setting-row"><div><b>{es ? "Prueba real (entorno Muse)" : "Real proof (Muse environment)"}</b>
      <small>{PROOF_2026_12_22.map(p => `${p.what}: ${p.result}`).join(" · ")}</small></div></div>
    <div className="setting-row"><div><b>VpnHood original</b>
      <small>Had: {ORIGINAL_VPNHOOD_AUDIT.had}. Missing: {ORIGINAL_VPNHOOD_AUDIT.missing}. Fixed: {ORIGINAL_VPNHOOD_AUDIT.fixed}.</small></div></div>
    {msg && <p role="status">{msg}</p>}
  </section>;
}
