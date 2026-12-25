import { splitSummary } from "../lib/round4";
import { useEffect, useRef, useState } from "react";
import { Activity, Download, Globe2, Plus, RefreshCw, ScrollText, Trash2, Upload } from "lucide-react";
import { MaskedIp } from "./MaskedIp";
import { appendLog, compareVersions, DDNS_PROVIDERS, ddnsUpdateUrl, exportSettings, makeLogEntry, parseImportedSettings, sanitizeSplitTunnel, sparklinePoints, statsSummary, validateDdnsHost, type LogEntry, type SplitTunnel, type StatSample } from "../lib/enhance";

export const APP_VERSION = "0.2.4";
function load<T>(key: string, fallback: T): T { try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; } catch { return fallback; } }
export function logEvent(level: LogEntry["level"], message: string) {
  try { localStorage.setItem("wicked.logs", JSON.stringify(appendLog(load<LogEntry[]>("wicked.logs", []), makeLogEntry(level, message)))); } catch {}
}

export function StatsIpPanel() {
  const [samples, setSamples] = useState<StatSample[]>(() => load("wicked.statSamples", []));
  const [info, setInfo] = useState(""); const [busy, setBusy] = useState(false);
  const [foundIp, setFoundIp] = useState<{ ip: string; place: string; ms: number } | null>(null);
  const probe = async () => {
    setBusy(true); const t0 = performance.now();
    try {
      const r = await fetch("https://api.ipify.org?format=json", { cache: "no-store" });
      const j = await r.json(); const ms = Math.round(performance.now() - t0);
      const next = [...samples, { at: Date.now(), latencyMs: ms }].slice(-60);
      setSamples(next); localStorage.setItem("wicked.statSamples", JSON.stringify(next));
      let place = "";
      try { const g = await (await fetch("https://ipapi.co/json/")).json(); if (g.city) place = ` · ${g.city}, ${g.country_name || ""} · ${g.org || ""}`; } catch {}
      setFoundIp({ ip: String(j.ip), place, ms }); setInfo("");
      logEvent("info", `IP check probe ${ms}ms`);
    } catch { setInfo("Check failed (offline?)."); logEvent("warn", "IP check failed"); }
    setBusy(false);
  };
  const s = statsSummary(samples);
  return <section className="module" aria-label="Connection stats and IP checker">
    <div className="module-title"><div><h2><Activity size={17}/> Stats & IP / location checker</h2>
    <p>Probe latency history (real measurements to the IP service — not tunnel throughput; the engine reports no telemetry yet).</p></div>
    <span className="data-tag">MEASURED</span></div>
    {samples.length ? <svg viewBox="0 0 300 64" width="100%" height="64" role="img" aria-label={`Latency graph, average ${s.avg} milliseconds`}>
      <polyline points={sparklinePoints(samples)} fill="none" stroke="#a5ff65" strokeWidth="2"/></svg>
      : <div className="empty">No samples yet — run a check.</div>}
    <p style={{fontSize:11}}>Samples {s.count} · min {s.min} ms · avg {s.avg} ms · max {s.max} ms · jitter {s.jitter} ms</p>
    <button className="outline" onClick={probe} disabled={busy}><Globe2 size={14}/> {busy ? "Checking…" : "Check my IP / location + record latency"}</button>
    {foundIp && <div className="module-foot" role="status">Public IP <MaskedIp ip={foundIp.ip} detail={foundIp.place.replace(/^ · /, "")}/> · probe {foundIp.ms} ms. Hidden by default — this is your real IP unless a tunnel is active.</div>}
    {info && <div className="module-foot" role="status">{info}</div>}
  </section>;
}

export function DdnsPanel() {
  const [host, setHost] = useState(() => localStorage.getItem("wicked.ddnsHost") || "");
  const [msg, setMsg] = useState("");
  const save = () => { const e = validateDdnsHost(host); if (e) { setMsg(e); return; } localStorage.setItem("wicked.ddnsHost", host.trim().toLowerCase()); setMsg("Saved. Use this hostname as your home-server endpoint so it keeps working when your home IP changes."); };
  const resolve = async () => {
    const e = validateDdnsHost(host); if (e) { setMsg(e); return; }
    try { const j = await (await fetch(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(host.trim())}&type=A`, { headers: { accept: "application/dns-json" } })).json();
      const a = j.Answer?.find((x: any) => x.type === 1)?.data;
      setMsg(a ? `${host.trim()} currently points to your public IP (hidden). Compare with "What is my public IP?" in Home server.` : "No A record found yet — DDNS may still be updating.");
    } catch { setMsg("DNS lookup failed (offline?)."); }
  };
  return <section className="module" aria-label="DDNS helper">
    <div className="module-title"><div><h2><RefreshCw size={17}/> DDNS helper (free)</h2>
    <p>Home IPs change. A free DDNS hostname follows your home IP. Wicked never asks for or stores your DDNS token — put the update URL in your router/provider.</p></div></div>
    <div className="form-grid"><label>DDNS HOSTNAME<input value={host} onChange={e => setHost(e.target.value)} placeholder="yourname.duckdns.org"/></label></div>
    <div style={{display:"flex",gap:8,flexWrap:"wrap",marginTop:10}}>
      <button className="primary-action" onClick={save}>Save hostname</button>
      <button className="outline" style={{width:"auto"}} onClick={resolve}>Check where it points</button>
    </div>
    {msg && <div className="module-foot" role="status">{msg}</div>}
    {DDNS_PROVIDERS.map(p => <div className="setting-row" key={p.name}><div><b>{p.name}</b>
      <small>Sign up: {p.signup} · Router update URL: {ddnsUpdateUrl(p.template, host || "yourhost")}</small></div></div>)}
  </section>;
}

export function SplitTunnelPanel({ lang = "en" }: { lang?: string } = {}) {
  const [split, setSplit] = useState<SplitTunnel>(() => sanitizeSplitTunnel(load("wicked.splitTunnel", null)));
  const [app, setApp] = useState("");
  useEffect(() => { localStorage.setItem("wicked.splitTunnel", JSON.stringify(split)); }, [split]);
  const add = () => { const a = app.trim(); if (!a) return; setSplit(s => sanitizeSplitTunnel({ ...s, apps: [...new Set([...s.apps, a])] })); setApp(""); };
  return <section className="module" aria-label="Split tunnel app list">
    <div className="module-title"><div><h2>Split tunnel apps</h2>
    <p>{lang==="es"?"Elige qué apps usan la VPN. Guardado local; la aplicación necesita el motor (aún no activo).":"Choose which apps use the VPN. Saved locally; enforcement needs the engine (not active yet) — nothing is routed differently today."}</p></div>
    <span className="status-pill">ENGINE REQUIRED</span></div><div className="module-foot" role="status">{splitSummary(split.mode, split.apps, lang==="es")}</div>
    <div className="form-grid">
      <label>MODE<select value={split.mode} onChange={e => setSplit(s => ({ ...s, mode: e.target.value as SplitTunnel["mode"] }))}>
        <option value="off">Off — everything through VPN</option>
        <option value="include">Only listed apps through VPN</option>
        <option value="exclude">Everything except listed apps</option></select></label>
      <label>APP NAME / EXE<input value={app} onChange={e => setApp(e.target.value)} placeholder="chrome.exe" onKeyDown={e => e.key === "Enter" && add()}/></label>
    </div>
    <button className="primary-action" onClick={add}><Plus size={15}/> Add app</button>
    {split.apps.map(a => <div className="proxy-row" key={a}><div className="proxy-details"><b>{a}</b></div>
      <button className="icon-btn" aria-label={`Remove ${a}`} onClick={() => setSplit(s => ({ ...s, apps: s.apps.filter(x => x !== a) }))}><Trash2 size={15}/></button></div>)}
  </section>;
}

export function SettingsToolsPanel({ autoUpdate, onToggleAutoUpdate }: { autoUpdate: boolean; onToggleAutoUpdate: () => void }) {
  const [msg, setMsg] = useState(""); const fileRef = useRef<HTMLInputElement>(null);
  const [logs, setLogs] = useState<LogEntry[]>(() => load("wicked.logs", []));
  const doExport = () => {
    const store: Record<string, string | null> = {};
    for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i)!; store[k] = localStorage.getItem(k); }
    const url = URL.createObjectURL(new Blob([exportSettings(store)], { type: "application/json" }));
    const a = document.createElement("a"); a.href = url; a.download = "wicked-vpn-settings.json"; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000); setMsg("Settings exported (no keys/secrets included).");
  };
  const doImport = async (f: File) => {
    const parsed = parseImportedSettings(await f.text());
    if (!parsed) { setMsg("Import refused: not a Wicked settings file, or it contained secrets."); return; }
    Object.entries(parsed).forEach(([k, v]) => localStorage.setItem(k, v));
    setMsg("Imported. Reloading…"); setTimeout(() => location.reload(), 600);
  };
  const checkUpdate = async () => {
    setMsg("Checking GitHub…");
    try {
      const j = await (await fetch("https://api.github.com/repos/Tone730/WickedVpn/releases/latest")).json();
      if (!j.tag_name) { setMsg(`No published release yet. You are on ${APP_VERSION}.`); return; }
      setMsg(compareVersions(j.tag_name, APP_VERSION) > 0 ? `Update available: ${j.tag_name} (you have ${APP_VERSION}).` : `Up to date (${APP_VERSION}).`);
    } catch { setMsg("Update check failed (offline?)."); }
  };
  useEffect(() => { if (autoUpdate) void checkUpdate(); }, []); // only when user turned it ON
  return <section className="module" aria-label="Settings tools">
    <div className="module-title"><div><h2>Backup, updates & logs</h2><p>Export/import preferences, optional update check, redacted local logs.</p></div></div>
    <div className="setting-row"><div><b>Auto-update check</b><small>Off by default. When on, checks GitHub once at launch. Never installs by itself.</small></div>
      <button className={autoUpdate ? "switch-control on" : "switch-control"} onClick={onToggleAutoUpdate} aria-label="Toggle auto-update check" aria-pressed={autoUpdate}><i/></button></div>
    <div style={{display:"flex",gap:8,flexWrap:"wrap",marginTop:10}}>
      <button className="outline" style={{width:"auto"}} onClick={doExport}><Download size={14}/> Export settings</button>
      <button className="outline" style={{width:"auto"}} onClick={() => fileRef.current?.click()}><Upload size={14}/> Import settings</button>
      <button className="outline" style={{width:"auto"}} onClick={checkUpdate}><RefreshCw size={14}/> Check for updates now</button>
      <input ref={fileRef} type="file" accept="application/json" hidden aria-label="Import settings file"
        onChange={e => e.target.files?.[0] && doImport(e.target.files[0])}/>
    </div>
    {msg && <div className="module-foot" role="status">{msg}</div>}
    <h3 style={{fontSize:12,marginTop:16}}><ScrollText size={14}/> Logs (redacted — keys & public IPs hidden)</h3>
    {logs.length === 0 ? <div className="empty">No logs yet.</div> :
      <pre style={{whiteSpace:"pre-wrap",fontSize:10,maxHeight:180,overflow:"auto"}} tabIndex={0} aria-label="Redacted logs">
        {logs.slice(-50).map(l => `${l.at} [${l.level}] ${l.message}`).join("\n")}</pre>}
    <button className="outline" style={{width:"auto"}} onClick={() => { localStorage.removeItem("wicked.logs"); setLogs([]); }}>Clear logs</button>
  </section>;
}
