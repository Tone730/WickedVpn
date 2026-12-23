import { useEffect, useState } from "react";
import { Star, Clock3, Gauge, ShieldCheck, AlertTriangle, RefreshCw, Server } from "lucide-react";
import { WICKED_BACKEND } from "../lib/round2";
import { parseRealDirectory, sortLocations, dnsLeakVerdict, ipv6LeakVerdict, type RealLocation, type LeakVerdict } from "../lib/round4";
import type { Lang } from "../lib/enhance2";
const L = (lang: Lang, en: string, es: string) => lang === "es" ? es : en;
export const WICKED_SERVER_IP = "74.208.225.26";

// Real locations picker: live /directory from John's server. Sample rows
// are dropped by parseRealDirectory — only servers that can tunnel show.
export function LocationsPicker({ lang, connected, favorites, recents, onToggleFavorite, onPick }: {
  lang: Lang; connected: boolean; favorites: string[]; recents: string[];
  onToggleFavorite: (id: string) => void; onPick: (r: RealLocation) => void;
}) {
  const [rows, setRows] = useState<RealLocation[] | null>(null);
  const [ping, setPing] = useState<number | null>(null);
  const load = async () => {
    const t0 = performance.now();
    try {
      const r = await fetch(`${WICKED_BACKEND}/directory`, { cache: "no-store", signal: AbortSignal.timeout(8000) });
      setPing(Math.round(performance.now() - t0));
      setRows(parseRealDirectory(await r.json()));
    } catch { setRows([]); setPing(null); }
  };
  useEffect(() => { void load(); }, []);
  const sorted = sortLocations(rows ?? [], favorites, recents);
  return <section className="module speed-panel" aria-label="Real Wicked locations">
    <div className="module-title"><div><h2>{L(lang, "Pick a location", "Elige una ubicación")}</h2>
      <p>{L(lang, "Live from your Wicked server — favorites first, then recents, then least loaded.", "En vivo desde tu servidor Wicked — favoritos primero, luego recientes, luego menos cargado.")}</p></div>
      <button className="outline" style={{ width: "auto", marginTop: 0 }} onClick={() => void load()}><RefreshCw size={13}/> {L(lang, "Refresh", "Actualizar")}</button></div>
    {rows === null && <div className="empty">{L(lang, "Loading real servers…", "Cargando servidores reales…")}</div>}
    {rows !== null && sorted.length === 0 && <div className="module-foot"><AlertTriangle size={14}/> {L(lang, "Server directory unreachable right now — CONNECT still uses your saved Wicked server.", "Directorio no disponible ahora — CONECTAR sigue usando tu servidor guardado.")}</div>}
    {sorted.map(r => <div className="location-row" key={r.id}>
      <div className="country-flag">{r.code}</div>
      <div className="location-name"><b>{r.city} <button className="icon-btn" aria-pressed={favorites.includes(r.id)}
        aria-label={(favorites.includes(r.id) ? "Remove favorite " : "Add favorite ") + r.city}
        onClick={() => onToggleFavorite(r.id)}><Star size={13} fill={favorites.includes(r.id) ? "currentColor" : "none"}/></button>
        {recents.includes(r.id) && <Clock3 size={12}/>}</b>
        <small>{r.country} · {r.status}{r.peers !== null ? ` · ${r.peers} ${L(lang, "connected", "conectados")}` : ""}</small></div>
      <div className="latency"><Gauge size={14}/>{r.latencyMs ?? ping ?? "—"} ms</div>
      <div className="load-cell">{r.loadPct !== null
        ? <><div className="load-track"><i style={{ width: Math.min(100, r.loadPct) + "%" }}/></div><small>{Math.round(r.loadPct)}%</small></>
        : <small>{connected ? L(lang, "connected", "conectado") : L(lang, "ready", "listo")}</small>}</div>
      <button className="select-btn" onClick={() => onPick(r)}>{connected ? L(lang, "Selected", "Seleccionado") : L(lang, "Connect", "Conectar")}</button>
    </div>)}
  </section>;
}

// Real leak check: exit IP from John's own backend /leak/echo + IPv6 echo.
// Honest verdicts — indicative DNS, plain IPv6 truth.
export function LeakCheckPanel({ lang, connected }: { lang: Lang; connected: boolean }) {
  const [dns, setDns] = useState<LeakVerdict | null>(null);
  const [v6, setV6] = useState<LeakVerdict | null>(null);
  const [exit, setExit] = useState("");
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    let exitIp: string | null = null;
    try {
      const r = await fetch(`${WICKED_BACKEND}/leak/echo`, { cache: "no-store", signal: AbortSignal.timeout(8000) });
      const j = await r.json(); exitIp = typeof j.ip === "string" ? j.ip : null;
    } catch { exitIp = null; }
    setExit(exitIp ?? "");
    setDns(dnsLeakVerdict({ connected, exitIp, serverIp: WICKED_SERVER_IP }, lang === "es"));
    let v6Exit: string | null = null;
    try {
      const r = await fetch("https://api6.ipify.org?format=json", { cache: "no-store", signal: AbortSignal.timeout(6000) });
      const j = await r.json(); v6Exit = typeof j.ip === "string" && j.ip.includes(":") ? j.ip : null;
    } catch { v6Exit = null; }
    setV6(ipv6LeakVerdict({ connected, v6Exit }, lang === "es"));
    setBusy(false);
  };
  const row = (title: string, v: LeakVerdict | null) => <div className="security-card">
    {v?.status === "leak" ? <AlertTriangle size={19}/> : <ShieldCheck size={19}/>}
    <div><b>{title}</b><small>{v ? v.detail : L(lang, "Not run yet.", "Aún no ejecutado.")}</small></div>
    <span>{v ? v.status.toUpperCase() : "—"}</span></div>;
  return <section className="module speed-panel" aria-label="Leak check">
    <div className="module-title"><div><h2>{L(lang, "DNS & IPv6 leak check", "Prueba de fugas DNS e IPv6")}</h2>
      <p>{L(lang, "Real exit-IP check against your Wicked server. Connect first for a true verdict.", "Prueba real de IP de salida contra tu servidor Wicked. Conecta primero.")}</p></div>
      <span className="data-tag"><Server size={12}/> REAL</span></div>
    {row(L(lang, "DNS / exit leak", "Fuga DNS / salida"), dns)}
    {row(L(lang, "IPv6 leak", "Fuga IPv6"), v6)}
    {exit && <div className="module-foot">{L(lang, "Observed exit: ", "Salida observada: ")}{exit}</div>}
    <button className="primary-action" disabled={busy} onClick={() => void run()}>
      <ShieldCheck size={15}/> {busy ? L(lang, "Checking…", "Probando…") : L(lang, "Run leak check", "Ejecutar prueba")}</button>
  </section>;
}
