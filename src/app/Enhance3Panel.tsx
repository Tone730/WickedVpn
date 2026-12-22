import { useState } from "react";
import { AlertTriangle, Gauge, Globe2, KeyRound, MapPin, Shield } from "lucide-react";
import type { Lang } from "../lib/enhance2";
import { generateAccountId, validAccountId } from "../lib/vpn-core";
import { LAND_PATHS, projectMap } from "../lib/worldmap";
import { LOCATION_COORDS, simulatedLoad, SIMULATED_LABEL, validateBackendUrl, backendHealthUrl,
  PLANS, PAYMENT_NOTE, DEFAULT_AMNEZIA, validateAmnezia, amneziaSnippet, recommendMtu, type LinkType,
  DNS_BENCH_TARGETS, rankDnsResults, sanitizeLeakHistory, pushLeakHistory, t3 } from "../lib/enhance3";

type Loc = { id: string; city: string; country: string; load: number; sample: boolean };
export function LocationMap({ locations, lang, onSelect }: { locations: Loc[]; lang: Lang; onSelect: (l: any) => void }) {
  const [sim, setSim] = useState(false); // simulation OFF by default
  const dots = locations.filter(l => LOCATION_COORDS[l.id]);
  return <section className="module"><div className="module-title"><div>
    <h2><MapPin size={17}/> {t3(lang, "map")}</h2><p>{t3(lang, "sampleOnly")}</p></div>
    <span className="data-tag">SAMPLE MAP</span></div>
    <svg viewBox="0 0 100 50" role="img" aria-label={t3(lang, "map")} style={{ width: "100%", background: "linear-gradient(180deg,#0b2a4a,#0e3a5f)", borderRadius: 12 }}>
      {[0, 12.5, 25, 37.5, 50].map(y => <line key={y} x1="0" x2="100" y1={y} y2={y} stroke="rgba(255,255,255,.14)" strokeWidth=".15"/>)}
      {[0, 25, 50, 75, 100].map(x => <line key={x} y1="0" y2="50" x1={x} x2={x} stroke="rgba(255,255,255,.14)" strokeWidth=".15"/>)}
      {LAND_PATHS.map(c => <path key={c.id} d={c.d} fill="#2e7d4f" stroke="#9fd8b4" strokeWidth=".18" strokeLinejoin="round">
        <title>{lang === "es" ? c.labelEs : c.label}</title></path>)}
      {LAND_PATHS.filter(c => ["north-america","south-america","africa","europe","asia","australia"].includes(c.id))
        .map(c => <text key={c.id} x={c.labelX} y={c.labelY} fontSize="2.1" textAnchor="middle"
          fill="rgba(255,255,255,.75)" style={{ pointerEvents: "none" }}>{lang === "es" ? c.labelEs : c.label}</text>)}
      {dots.map(l => { const c = LOCATION_COORDS[l.id]; const p = projectMap(c.lat, c.lon);
        const load = sim ? simulatedLoad(l.id, Date.now()) : l.load;
        return <g key={l.id} onClick={() => onSelect(l)} style={{ cursor: "pointer" }}>
          <circle cx={p.x} cy={p.y} r={1 + load / 40} fill={l.sample ? "none" : load > 60 ? "#e5534b" : load > 35 ? "#d29922" : "#3fb950"}
            stroke={l.sample ? "#d29922" : "none"} strokeWidth=".3" opacity=".9">
            <title>{l.city}, {l.country}{l.sample ? " (sample — cannot tunnel)" : ""} — {sim ? `${load}% simulated` : `${load}% sample load`}</title></circle>
          <text x={p.x + 1.6} y={p.y + .8} fontSize="2.2" fill="#fff">{l.city.split(" (")[0]}</text></g>; })}
    </svg>
    <div className="setting-row"><div><b>{t3(lang, "simulated")}</b><small>{SIMULATED_LABEL}</small></div>
      <button className={sim ? "switch-control on" : "switch-control"} aria-pressed={sim} aria-label="Toggle simulated load" onClick={() => setSim(v => !v)}><i/></button></div>
  </section>;
}

export function AccountPaymentPanel({ lang }: { lang: Lang }) {
  const [account, setAccount] = useState(() => localStorage.getItem("wicked.accountId") || "");
  const [backend, setBackend] = useState(() => localStorage.getItem("wicked.backendUrl") || "");
  const [msg, setMsg] = useState("");
  const check = async () => {
    const problem = validateBackendUrl(backend); if (problem) { setMsg(problem); return; }
    localStorage.setItem("wicked.backendUrl", backend.trim());
    try { const r = await fetch(backendHealthUrl(backend)); setMsg(r.ok ? "Backend answered /health OK." : `Backend answered HTTP ${r.status}.`); }
    catch { setMsg("Backend unreachable — no account server is live yet, this is expected."); }
  };
  return <section className="module"><div className="module-title"><div>
    <h2><KeyRound size={17}/> {t3(lang, "account")} & {t3(lang, "payment")}</h2>
    <p>Anonymous account number (no email). Local only until a real backend exists — losing it loses the account, like Mullvad.</p></div>
    <span className="data-tag">NO BACKEND YET</span></div>
    <div className="form-grid">
      <label>ACCOUNT NUMBER<input value={account} placeholder="0000 0000 0000 0000" aria-label="Account number"
        onChange={e => { setAccount(e.target.value); if (validAccountId(e.target.value)) localStorage.setItem("wicked.accountId", e.target.value); }}/></label>
      <label>BACKEND URL (https)<input value={backend} placeholder="https://account.example.com" aria-label="Backend URL" onChange={e => setBackend(e.target.value)}/></label>
    </div>
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
      <button className="outline" style={{ width: "auto", marginTop: 0 }} onClick={() => { const id = generateAccountId(); setAccount(id); localStorage.setItem("wicked.accountId", id); }}>Generate account number</button>
      <button className="outline" style={{ width: "auto", marginTop: 0 }} onClick={check}>Check backend</button>
    </div>
    {account && !validAccountId(account) && <div className="module-foot"><AlertTriangle size={14}/> Account number must be 16 digits.</div>}
    {msg && <div className="module-foot"><Globe2 size={14}/> {msg}</div>}
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
      {PLANS.map(p => <button key={p.id} className="outline" style={{ width: "auto", marginTop: 0 }} title={PAYMENT_NOTE}
        onClick={() => setMsg(`${p.label}: ${PAYMENT_NOTE} Free tunnels on the Overview Connect button work today.`)}>
        {p.label} — {p.priceNote} (not open)</button>)}
    </div>
    <div className="module-foot"><AlertTriangle size={14}/> {PAYMENT_NOTE}</div>
  </section>;
}

export function ToolsPanel({ lang }: { lang: Lang }) {
  const [am, setAm] = useState(DEFAULT_AMNEZIA);
  const [link, setLink] = useState<LinkType>("ethernet");
  const [obf, setObf] = useState(false);
  const [dnsRows, setDnsRows] = useState<{ name: string; dns: string; ms: number | null }[]>([]);
  const [dnsBusy, setDnsBusy] = useState(false);
  const [history, setHistory] = useState(() => { try { return sanitizeLeakHistory(JSON.parse(localStorage.getItem("wicked.leakHistory") || "[]")); } catch { return []; } });
  const amError = validateAmnezia(am); const mtu = recommendMtu(link, obf);
  const bench = async () => {
    setDnsBusy(true); const rows = [];
    for (const target of DNS_BENCH_TARGETS) {
      const t0 = performance.now(); let ms: number | null = null;
      try { await fetch(`${target.doh}?name=example.com&type=A`, { headers: { accept: "application/dns-json" } }); ms = Math.round(performance.now() - t0); } catch { ms = null; }
      rows.push({ name: target.name, dns: target.dns, ms });
    }
    setDnsRows(rankDnsResults(rows)); setDnsBusy(false);
  };
  const snapshotLeak = () => {
    let summary = "No leak results recorded yet — run the leak checks in Security first.";
    try { const r = JSON.parse(localStorage.getItem("wicked.leakResults") || "[]");
      if (Array.isArray(r) && r.length) summary = r.map((x: any) => `${x.check}: ${x.status}`).join(" · ").slice(0, 200); } catch {}
    const next = pushLeakHistory(history, { at: new Date().toISOString(), summary });
    setHistory(next); localStorage.setItem("wicked.leakHistory", JSON.stringify(next));
  };
  const num = (label: string, key: keyof typeof am) => <label key={key}>{label}
    <input type="number" value={am[key]} aria-label={label} onChange={e => setAm(s => ({ ...s, [key]: Number(e.target.value) }))}/></label>;
  return <>
    <section className="module"><div className="module-title"><div>
      <h2><Shield size={17}/> {t3(lang, "obfuscation")}</h2>
      <p>AmneziaWG junk-packet/header obfuscation for censored networks. Needs AmneziaWG on client AND server — stock WireGuard will not understand these lines.</p></div>
      <span className="data-tag">CONFIG ONLY</span></div>
      <div className="form-grid">{num("Jc junk packets", "jc")}{num("Jmin", "jmin")}{num("Jmax", "jmax")}
        {num("S1 padding", "s1")}{num("S2 padding", "s2")}{num("H1", "h1")}{num("H2", "h2")}{num("H3", "h3")}{num("H4", "h4")}</div>
      {amError ? <div className="module-foot"><AlertTriangle size={14}/> {amError}</div>
        : <pre style={{ whiteSpace: "pre-wrap", fontSize: 12, marginTop: 10 }}>{amneziaSnippet(am)}</pre>}
    </section>
    <section className="module"><div className="module-title"><div>
      <h2><Gauge size={17}/> {t3(lang, "mtu")} + {t3(lang, "dnsBench")}</h2>
      <p>MTU from overhead math; DNS timing is browser DoH timing (indicative, not system DNS).</p></div></div>
      <div className="form-grid">
        <label>CONNECTION<select value={link} aria-label="Connection type" onChange={e => setLink(e.target.value as LinkType)}>
          <option value="ethernet">Ethernet / cable (1500)</option><option value="pppoe">PPPoE DSL (1492)</option>
          <option value="mobile">Mobile / hotspot (1400)</option><option value="satellite">Satellite (1350)</option></select></label>
        <label>OBFUSCATION PADDING<select value={obf ? "yes" : "no"} aria-label="Obfuscation padding" onChange={e => setObf(e.target.value === "yes")}>
          <option value="no">No</option><option value="yes">Yes (AmneziaWG)</option></select></label>
      </div>
      <div className="module-foot"><Gauge size={14}/> Recommended MTU: <b>{mtu.mtu}</b> — {mtu.note}</div>
      <button className="primary-action" onClick={bench} disabled={dnsBusy}>{dnsBusy ? "Benchmarking…" : "Benchmark DNS (DoH)"}</button>
      {dnsRows.map(r => <div className="setting-row" key={r.dns}><div><b>{r.name}</b><small>DNS {r.dns}</small></div><span>{r.ms === null ? "failed" : `${r.ms} ms`}</span></div>)}
    </section>
    <section className="module"><div className="module-title"><div>
      <h2>{t3(lang, "leakHistory")}</h2><p>Local snapshots of leak-check status. No IP addresses are stored.</p></div></div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button className="outline" style={{ width: "auto", marginTop: 0 }} onClick={snapshotLeak}>Snapshot current leak results</button>
        <button className="outline" style={{ width: "auto", marginTop: 0 }} onClick={() => { setHistory([]); localStorage.removeItem("wicked.leakHistory"); }}>Clear history</button>
      </div>
      {history.length === 0 ? <div className="empty">No snapshots yet.</div>
        : history.map((h, i) => <div className="setting-row" key={i}><div><b>{h.at.slice(0, 16).replace("T", " ")}</b><small>{h.summary}</small></div></div>)}
    </section>
  </>;
}
