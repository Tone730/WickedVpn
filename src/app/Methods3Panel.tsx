import { useState } from "react";
import { METHODS_MATRIX, GUIDE_METHODS, SYSTEM_PROXY_GUIDE, PROXY_PORTS,
  proxyAddress, validateProxyUri, wiringLabel, t16, type ProxyKind } from "../lib/methods3";
import type { Lang } from "../lib/enhance2";

// v0.5.5: Shadowsocks/Xray/Hysteria2 proxy engines wired end-to-end
// (UI → IPC → service → bundled binary → SOCKS5 greeting = ready),
// plus the methods matrix so nothing claims wired without a handler.
export function Methods3Panel({ lang }: { lang: Lang }) {
  const es = lang === "es";
  const [uri, setUri] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [states, setStates] = useState<Record<string, string>>({});
  const d = () => (window as any).wickedDesktop;
  const check = uri.trim() ? validateProxyUri(uri) : null;

  async function start() {
    if (!check?.ok || !check.kind) { setMsg(check?.detail ?? ""); return; }
    if (!d()?.proxyStart) { setMsg(es ? "Necesita la app de escritorio (EXE) actual." : "Needs the current desktop app (EXE). Nothing is connected."); return; }
    setBusy(true);
    try {
      const r = await d().proxyStart(check.kind, uri.trim());
      setStates(s => ({ ...s, [check.kind!]: r?.detail ?? "unknown" }));
      setMsg(r?.success
        ? `${check.detail} Engine: ${r.detail}. SOCKS5 ${proxyAddress(check.kind)}${PROXY_PORTS[check.kind].http ? ` · HTTP 127.0.0.1:${PROXY_PORTS[check.kind].http}` : ""}. Verify IP moves (Overview health check).`
        : `${es ? "El servicio rechazó" : "Service refused"} (${r?.errorCode || "unknown"}): ${r?.detail || ""} — ${es ? "nada se fingió" : "nothing was faked"}.`);
      if (r?.success) setUri("");
    } catch { setMsg(es ? "Servicio no disponible — nada conectado." : "Service unavailable — nothing is connected."); }
    finally { setBusy(false); }
  }
  async function act(kind: ProxyKind, fn: "proxyStatus" | "proxyStop") {
    if (!d()?.[fn]) { setMsg(es ? "Necesita la app de escritorio (EXE) actual." : "Needs the current desktop app (EXE)."); return; }
    setBusy(true);
    try {
      const r = await d()[fn](kind);
      setStates(s => ({ ...s, [kind]: r?.detail ?? "unknown" }));
      setMsg(`${kind}: ${r?.detail ?? r?.errorCode ?? "unknown"}`);
    } catch { setMsg(es ? "Servicio no disponible." : "Service unavailable."); }
    finally { setBusy(false); }
  }
  const copy = async (text: string) => {
    try { await navigator.clipboard.writeText(text); setMsg(`${es ? "Copiado" : "Copied"}: ${text}`); }
    catch { setMsg(text); }
  };

  return <section className="module">
    <div className="module-title"><div><h2>{t16(lang, "title")}</h2>
      <p>{t16(lang, "note")}</p></div><span className="data-tag">v0.5.5</span></div>
    <input value={uri} onChange={e => setUri(e.target.value)} style={{ width: "100%" }}
      placeholder={t16(lang, "paste")} aria-label="Proxy link" autoComplete="off" />
    {check && <p><small>{check.ok ? "✓ " : "✗ "}{check.detail}</small></p>}
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
      <button className="outline" disabled={busy} onClick={() => void start()}>{t16(lang, "start")}</button>
      {(Object.keys(PROXY_PORTS) as ProxyKind[]).map(kind => <span key={kind}>
        <button className="outline" disabled={busy} onClick={() => void act(kind, "proxyStatus")}>
          {kind} {t16(lang, "status")}{states[kind] ? `: ${states[kind]}` : ""}</button>
        <button className="outline" disabled={busy} onClick={() => void act(kind, "proxyStop")}>
          {kind} {t16(lang, "stop")}</button>
        <button className="outline" disabled={busy} onClick={() => void copy(proxyAddress(kind))}>
          {t16(lang, "copySocks")} {proxyAddress(kind)}</button>
      </span>)}
    </div>
    {msg && <p><small role="status">{msg}</small></p>}
    <p><small>{SYSTEM_PROXY_GUIDE}</small></p>
    <h3>{t16(lang, "matrix")}</h3>
    {METHODS_MATRIX.map(m => <div className="setting-row" key={m.id}><div>
      <b>{m.name}</b>
      <small>{wiringLabel(m.wiring, lang)} · {m.fullDevice ? t16(lang, "fullDevice") : t16(lang, "proxyOnly")} — {m.note}</small>
    </div></div>)}
    <h3>{t16(lang, "guides")}</h3>
    {GUIDE_METHODS.map(g => <div className="setting-row" key={g.id}><div>
      <b>{g.name}</b><small>{g.steps}</small>
      <a href={g.url} target="_blank" rel="noreferrer">{es ? "Página oficial" : "Official page"} ↗</a>
    </div></div>)}
  </section>;
}
