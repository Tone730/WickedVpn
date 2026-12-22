import { useEffect, useState } from "react";
import { Rocket } from "lucide-react";
import { SETUP_STEPS, readiness, validateBackendUrl, friendlyError, READINESS_NOTE } from "../lib/readiness";
import type { Lang } from "../lib/enhance2";

// v0.4.3 full-use setup wizard: real checks only, honest error states.
export function SetupPanel({ lang }: { lang: Lang }) {
  const es = lang === "es";
  const [backend, setBackend] = useState(() => localStorage.getItem("wicked.backendUrl") || "");
  const [account, setAccount] = useState("");
  const [health, setHealth] = useState<boolean | null>(null);
  const [dirReal, setDirReal] = useState<boolean | null>(null);
  const [verified, setVerified] = useState<boolean | null>(null);
  const [active, setActive] = useState<boolean | null>(null);
  const [connected, setConnected] = useState(false);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const bridge = Boolean(window.wickedDesktop?.connectWireGuard);

  useEffect(() => { localStorage.setItem("wicked.backendUrl", backend); }, [backend]);
  useEffect(() => {
    const t = window.setInterval(async () => {
      try { const r: any = await window.wickedDesktop?.status(); setConnected(r?.status?.phase === "connected"); }
      catch { setConnected(false); }
    }, 5000);
    return () => window.clearInterval(t);
  }, []);

  const check = async () => {
    setBusy(true); setMsg("");
    const v = validateBackendUrl(backend);
    if (!v.ok) { setMsg(v.error!); setBusy(false); return; }
    if (v.warning) setMsg(v.warning);
    try {
      const h = await fetch(v.url + "/health"); const hj = await h.json().catch(() => ({}));
      setHealth(Boolean(h.ok && hj.ok !== false));
      const d = await fetch(v.url + "/directory"); const dj = await d.json().catch(() => ({}));
      const locs = dj.locations ?? dj.servers ?? [];
      setDirReal(Array.isArray(locs) && locs.length > 0 && dj.sample !== true);
      if (account.replace(/\D/g, "").length >= 16) {
        const r = await fetch(v.url + "/account/verify", { method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ accountNumber: account }) });
        const j = await r.json().catch(() => ({}));
        setVerified(Boolean(j.ok));
        setActive(j.ok ? (j.access === "active" || j.status === "active") : false);
        if (!j.ok) { const f = friendlyError(j.error || "verify failed"); setMsg(`${f.what} ${f.next}`); }
      }
    } catch (e: any) {
      setHealth(false);
      const f = friendlyError(e?.message || "failed to fetch");
      setMsg(`${f.what} ${f.next}`);
    } finally { setBusy(false); }
  };

  const r = readiness({ desktopBridge: bridge, backendUrl: backend, backendHealth: health,
    directoryReal: dirReal, accountVerified: verified, accountActive: active,
    connected, ipMoved: null });
  const icon = (s: string) => s === "done" ? "✅" : s === "blocked" ? "⛔" : s === "todo" ? "⬜" : "❔";

  return <section className="module">
    <div className="module-title"><div><h2><Rocket size={17}/> {es ? "Configuración completa" : "Full-use setup"}</h2>
      <p>{READINESS_NOTE}</p></div><span className="data-tag">{r.percent}% {es ? "PROBADO" : "PROVEN"}</span></div>
    <div className="form-grid">
      <label>{es ? "URL del backend" : "Backend URL"}<input value={backend} onChange={e => setBackend(e.target.value)} placeholder="https://your-backend.example"/></label>
      <label>{es ? "Cuenta (16 dígitos)" : "Account (16 digits)"}<input value={account} onChange={e => setAccount(e.target.value)} placeholder="1234 5678 9012 3456" autoComplete="off"/></label>
    </div>
    <button className="primary-action" disabled={busy} onClick={check}>{busy ? "…" : es ? "Comprobar de verdad" : "Run real checks"}</button>
    {SETUP_STEPS.map(s => <div className="setting-row" key={s.id}>
      <div><b>{icon(r.steps[s.id])} {es ? s.titleEs : s.title}</b><small>{es ? s.howEs : s.how}</small></div>
    </div>)}
    <div className="module-foot">{r.verdict}</div>
    {msg && <div className="module-foot">{msg}</div>}
  </section>;
}
