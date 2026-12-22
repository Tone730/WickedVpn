import { useMemo, useState } from "react";
import { CATEGORIES, rankByCategory, sanitizeSmartRules, evaluateSmartRules,
  validateException, PRIVACY_GUARD, privacyGuardScore, validDedicatedToken,
  type ServerCategory, type SmartRules, type ExceptionRule } from "../lib/categories";
import type { Lang } from "../lib/enhance2";

// v0.4.5: task categories, smart rules, exceptions, privacy guard,
// token dedicated IP. Automation OFF by default; exceptions warn loudly.
function load<T>(key: string, fallback: T): T {
  try { return JSON.parse(localStorage.getItem(key) || "null") ?? fallback; } catch { return fallback; }
}
export function CategoriesPanel({ lang, locations }: { lang: Lang; locations: any[] }) {
  const es = lang === "es";
  const [cat, setCat] = useState<ServerCategory>("general");
  const [rules, setRules] = useState<SmartRules>(() => sanitizeSmartRules(load("wicked.smartRules", {})));
  const [ssid, setSsid] = useState(""); const [app, setApp] = useState("");
  const [exceptions, setExceptions] = useState<ExceptionRule[]>(() => load("wicked.exceptions", []));
  const [exc, setExc] = useState(""); const [excMsg, setExcMsg] = useState("");
  const [guard, setGuard] = useState<string[]>(() => load("wicked.privacyGuard", []));
  const [token, setToken] = useState("");
  const ranked = useMemo(() => rankByCategory(locations, cat), [locations, cat]);
  const score = privacyGuardScore(guard);
  const saveRules = (r: SmartRules) => { const s = sanitizeSmartRules(r); setRules(s); localStorage.setItem("wicked.smartRules", JSON.stringify(s)); };
  const demo = evaluateSmartRules(rules, { kind: "wifi", ssid: ssid || "CoffeeShop", secured: false });
  return <section className="module">
    <div className="module-title"><div><h2>{es ? "Categorías y reglas inteligentes" : "Categories & smart rules"}</h2>
      <p>{es ? "Streaming / juegos / torrent / servidor propio. Etiqueta ≠ garantía." : "Streaming / gaming / torrenting / owner-operated lists. A label is not a guarantee."}</p></div>
      <span className="data-tag">v0.4.5</span></div>
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
      {CATEGORIES.map(c => <button key={c.id} className="outline" aria-pressed={cat === c.id}
        onClick={() => setCat(c.id)}>{es ? c.labelEs : c.label}</button>)}
    </div>
    <p><small>{es ? CATEGORIES.find(c => c.id === cat)?.noteEs : CATEGORIES.find(c => c.id === cat)?.note}</small></p>
    <p><small>{ranked.note}</small></p>
    {[...ranked.real, ...ranked.sample].slice(0, 5).map((l: any) =>
      <div className="setting-row" key={l.id}><div><b>{l.city}, {l.country}</b>
        <small>{l.sample ? "SAMPLE — not connectable" : "real server"}{l.streamingFor?.length ? " · " + l.streamingFor.join(", ") : ""}</small></div></div>)}
    <h3>{es ? "Reglas inteligentes (apagadas por defecto)" : "Smart rules (OFF by default)"}</h3>
    <div className="setting-row"><div><b>{es ? "Activar reglas" : "Enable smart rules"}</b>
      <small>{es ? "Conectar en Wi-Fi inseguro, al abrir apps, al iniciar." : "Auto-connect on unsecured Wi-Fi, app launch, startup."}</small></div>
      <button className={rules.enabled ? "switch-control on" : "switch-control"} aria-pressed={rules.enabled}
        aria-label="Toggle smart rules" onClick={() => saveRules({ ...rules, enabled: !rules.enabled })}><i /></button></div>
    <div className="form-grid">
      <label>{es ? "Wi-Fi inseguro" : "Unsecured Wi-Fi"}<select value={rules.onUnsecuredWifi}
        onChange={e => saveRules({ ...rules, onUnsecuredWifi: e.target.value as any })}>
        {["connect", "ask", "none"].map(a => <option key={a}>{a}</option>)}</select></label>
      <label>{es ? "Wi-Fi guardado (SSID)" : "Saved Wi-Fi (SSID)"}<input value={ssid} onChange={e => setSsid(e.target.value)} placeholder="HomeWiFi" /></label>
      <label>{es ? "App que conecta" : "App that triggers connect"}<input value={app} onChange={e => setApp(e.target.value)} placeholder="Steam" /></label>
    </div>
    <button className="outline" onClick={() => saveRules({ ...rules,
      savedSsids: ssid ? [...rules.savedSsids, ssid] : rules.savedSsids,
      appRules: app ? [...rules.appRules, { app, action: "connect" }] : rules.appRules })}>
      {es ? "Guardar SSID / app" : "Save SSID / app rule"}</button>
    <p><small>{es ? "Prueba Wi-Fi inseguro" : "Unsecured Wi-Fi test"}: <b>{demo.action}</b> — {demo.reason}</small></p>
    <h3>{es ? "Excepciones (fuera del túnel)" : "Exceptions (bypass tunnel)"}</h3>
    <p><small>⚠️ {es ? "El tráfico exceptuado muestra tu IP real." : "Exception traffic shows your real IP to that site/app."}</small></p>
    <div className="form-grid"><label>{es ? "Dominio" : "Domain"}<input value={exc} onChange={e => setExc(e.target.value)} placeholder="bank.example.com" /></label></div>
    <button className="outline" onClick={() => { const v = validateException({ type: "domain", value: exc });
      if (!v.ok) { setExcMsg(v.error || ""); return; }
      const next = [...exceptions, v.rule!]; setExceptions(next);
      localStorage.setItem("wicked.exceptions", JSON.stringify(next)); setExc(""); setExcMsg(v.warning); }}>
      {es ? "Agregar excepción" : "Add exception"}</button>
    {excMsg && <p><small>{excMsg}</small></p>}
    {exceptions.map((r, i) => <div className="setting-row" key={i}><div><b>{r.value}</b><small>bypass — real IP visible</small></div>
      <button className="outline" onClick={() => { const n = exceptions.filter((_, j) => j !== i);
        setExceptions(n); localStorage.setItem("wicked.exceptions", JSON.stringify(n)); }}>✕</button></div>)}
    <h3>{es ? "Guardia de privacidad" : "Privacy guard"} — {score.score}/100</h3>
    {PRIVACY_GUARD.map(item => <div className="setting-row" key={item.id}>
      <div><b>{es ? item.titleEs : item.title}</b><small>{item.where}</small></div>
      <button className={guard.includes(item.id) ? "switch-control on" : "switch-control"} aria-pressed={guard.includes(item.id)}
        aria-label={"Toggle " + item.title} onClick={() => { const n = guard.includes(item.id)
          ? guard.filter(g => g !== item.id) : [...guard, item.id];
          setGuard(n); localStorage.setItem("wicked.privacyGuard", JSON.stringify(n)); }}><i /></button></div>)}
    <h3>{es ? "IP dedicada por token" : "Token dedicated IP"}</h3>
    <p><small>{es ? "Token de un uso; al canjearlo se borra el registro del token." : "One-time token; redeeming deletes the token record — no token↔account link kept."}</small></p>
    <div className="form-grid"><label>Token<input value={token} onChange={e => setToken(e.target.value)} placeholder="WKD-XXXX-XXXX-XXXX" /></label></div>
    <p><small>{token ? (validDedicatedToken(token) ? "✓ format ok — redeem in Settings → Real tunnel / backend" : "✗ format: WKD-XXXX-XXXX-XXXX") : ""}</small></p>
  </section>;
}
