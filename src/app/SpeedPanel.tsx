import { useEffect, useRef, useState } from "react";
import { Gauge, ArrowDown, ArrowUp, Timer, Server, Gamepad2, Trash2 } from "lucide-react";
import { WICKED_BACKEND, mbps } from "../lib/round2";
import { liveRates, formatRate, pingStats, gamingVerdict, handshakeAge,
  handshakeFresh, sanitizeHistory, pushHistory, loadVerdict,
  type SpeedRun, type TrafficSample } from "../lib/speeds";
import type { Lang } from "../lib/enhance2";

// v0.7.2 round-3: network + connection speeds, all real.
// Live ↓/↑ from WireGuard byte counters, ping/jitter from timed /ping,
// server load from backend OS snapshot, full test = ping+down+up,
// history saved on this PC only.
export function SpeedPanel({ lang, connected, traffic }:
  { lang: Lang; connected: boolean; traffic: { rx: number; tx: number; hs: string | null } }) {
  const es = lang === "es";
  const L = (en: string, s: string) => es ? s : en;
  const [rates, setRates] = useState({ downMbps: 0, upMbps: 0 });
  const prev = useRef<TrafficSample | null>(null);
  const [ping, setPing] = useState<ReturnType<typeof pingStats>>(null);
  const [load, setLoad] = useState<any>(null);
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  const [history, setHistory] = useState<SpeedRun[]>(() => {
    try { return sanitizeHistory(JSON.parse(localStorage.getItem("wicked.speedHistory") || "[]")); }
    catch { return []; }
  });
  useEffect(() => {
    const cur = { rx: traffic.rx, tx: traffic.tx, at: Date.now() };
    if (connected) setRates(liveRates(prev.current, cur));
    else setRates({ downMbps: 0, upMbps: 0 });
    prev.current = cur;
  }, [traffic.rx, traffic.tx, connected]);
  const measurePing = async (n = 8) => {
    // HTTPS response time to the backend (TCP+TLS+HTTP through the
    // tunnel), NOT ICMP/game ping. First fetch is warmup (cold TLS)
    // and discarded so it cannot inflate the average.
    const samples: number[] = [];
    for (let i = 0; i <= n; i++) {
      const t0 = performance.now();
      const r = await fetch(`${WICKED_BACKEND}/ping`, { cache: "no-store", signal: AbortSignal.timeout(8000) });
      if (!r.ok) throw new Error(String(r.status));
      await r.json().catch(() => null);
      if (i > 0) samples.push(performance.now() - t0);
    }
    const stats = pingStats(samples);
    setPing(stats);
    return stats;
  };
  const fetchLoad = async () => {
    const r = await fetch(`${WICKED_BACKEND}/server/load`, { cache: "no-store", signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error(String(r.status));
    const j = await r.json();
    setLoad(j);
    return j;
  };
  useEffect(() => { // one honest snapshot on open; refresh is manual
    void (async () => { try { await measurePing(5); } catch { /* shown as — */ }
      try { await fetchLoad(); } catch { /* shown as unknown */ } })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const refresh = async () => {
    setBusy("refresh"); setMsg("");
    try { await measurePing(8); await fetchLoad(); }
    catch { setMsg(L("Server unreachable — check connection, retry.", "Servidor inalcanzable — revisa la conexión y reintenta.")); }
    finally { setBusy(""); }
  };
  const fullTest = async () => {
    setBusy("full"); setMsg(L("Testing ping, download and upload against your Wicked server…",
      "Probando ping, descarga y subida contra tu servidor Wicked…"));
    try {
      const stats = await measurePing(8);
      const t1 = performance.now();
      const rd = await fetch(`${WICKED_BACKEND}/speedtest?bytes=10000000`,
        { cache: "no-store", signal: AbortSignal.timeout(30000) });
      if (!rd.ok) throw new Error(String(rd.status));
      const buf = await rd.arrayBuffer();
      const down = mbps(buf.byteLength, performance.now() - t1);
      const payload = new Uint8Array(4_000_000);
      for (let i = 0; i < payload.length; i += 4096) payload[i] = i & 255;
      const t2 = performance.now();
      const ru = await fetch(`${WICKED_BACKEND}/speedtest/upload`, { method: "POST",
        body: payload, signal: AbortSignal.timeout(30000) });
      if (!ru.ok) throw new Error(String(ru.status));
      const uj = await ru.json().catch(() => ({}));
      const up = mbps(Number(uj.bytes) || payload.length, performance.now() - t2);
      const run: SpeedRun = { at: Date.now(), down, up, ping: stats?.median ?? 0, jitter: stats?.jitter ?? 0 };
      const next = pushHistory(history, run);
      setHistory(next);
      try { localStorage.setItem("wicked.speedHistory", JSON.stringify(next)); } catch { /* private mode */ }
      setMsg(`↓ ${down} Mbps · ↑ ${up} Mbps · ${run.ping} ms — ${gamingVerdict(stats?.median ?? null, stats?.jitter ?? null, es)}`);
      try { await fetchLoad(); } catch { /* load stays */ }
    } catch { setMsg(L("Speed test failed — server unreachable. Check connection, retry.",
      "Prueba falló — servidor inalcanzable. Revisa la conexión y reintenta.")); }
    finally { setBusy(""); }
  };
  const clearHistory = () => {
    setHistory([]);
    try { localStorage.removeItem("wicked.speedHistory"); } catch { /* ignore */ }
  };
  const fresh = handshakeFresh(traffic.hs);
  const card = (icon: any, label: string, value: string, sub: string) => (
    <div className="speed-card"><span className="speed-ic">{icon}</span>
      <small>{label}</small><b>{value}</b><em>{sub}</em></div>);
  return <section className="module speed-panel">
    <div className="module-title"><div>
      <h2><Gauge size={17} /> {L("Network & connection speed", "Velocidad de red y conexión")}</h2>
      <p>{L("Live tunnel rates from WireGuard counters. Response = HTTPS to your Wicked server (not ICMP). Speed test = single stream to that server only, 10 MB down / 4 MB up — short-test numbers, not your line max.",
        "Tasas del túnel en vivo, ping, jitter y carga del servidor — medido, nunca estimado.")}</p>
    </div><span className="data-tag">{connected ? "LIVE" : L("NOT CONNECTED", "NO CONECTADO")}</span></div>
    <div className="speed-grid">
      {card(<ArrowDown size={16} />, L("Download (live)", "Descarga (en vivo)"),
        connected ? formatRate(rates.downMbps) : "—",
        connected ? `↓ ${(traffic.rx / 1048576).toFixed(2)} MB ${L("total", "total")}` : L("connect to measure", "conecta para medir"))}
      {card(<ArrowUp size={16} />, L("Upload (live)", "Subida (en vivo)"),
        connected ? formatRate(rates.upMbps) : "—",
        connected ? `↑ ${(traffic.tx / 1048576).toFixed(2)} MB ${L("total", "total")}` : L("connect to measure", "conecta para medir"))}
      {card(<Timer size={16} />, L("Server response (HTTPS)", "Respuesta del servidor (HTTPS)"),
        ping ? `${ping.median} ms` : "—",
        ping ? `${L("median", "mediana")} · ${L("jitter", "jitter")} ${ping.jitter} ms · ${ping.min}–${ping.max} ms · ${L("not ICMP/game ping", "no es ping ICMP/de juego")}` : L("not measured yet", "aún sin medir"))}
      {card(<Server size={16} />, L("Server load", "Carga del servidor"),
        load ? `${load.loadPct}%` : "—",
        load ? `${loadVerdict(load.loadPct, es)} · ${load.peers ?? 0} ${L("peer records (not live users)", "registros de pares (no usuarios en vivo)")}` : L("unknown", "desconocida"))}
    </div>
    <div className="speed-meta">
      <span><Gamepad2 size={14} /> {gamingVerdict(ping?.median ?? null, ping?.jitter ?? null, es) + L(" (from HTTPS response — in-game ping will differ)", " (desde respuesta HTTPS — el ping en juego será distinto)")}</span>
      <span className={connected && !fresh ? "speed-warn" : ""}>
        {connected ? handshakeAge(traffic.hs, Date.now(), es) +
          (!fresh ? L(" — stale, tunnel may be dead. Reconnect.", " — viejo, el túnel puede estar caído. Reconecta.") : "")
          : L("Handshake age shows here once connected.", "La edad del handshake se muestra al conectar.")}
      </span>
      {load?.memPct != null && <span>{L("Server memory", "Memoria del servidor")} {load.memPct}% · {L("uptime", "activo")} {Math.floor((load.uptimeSec ?? 0) / 3600)}h</span>}
    </div>
    <div className="speed-actions">
      <button className="primary-action" disabled={busy !== ""} onClick={() => void fullTest()}>
        <Gauge size={15} /> {busy === "full" ? L("Testing…", "Probando…") : L("Full speed test (down + up + ping)", "Prueba completa (descarga + subida + ping)")}</button>
      <button className="outline" style={{ width: "auto", marginTop: 0 }} disabled={busy !== ""}
        onClick={() => void refresh()}>{busy === "refresh" ? L("Working…", "Trabajando…") : L("Refresh ping & load", "Actualizar ping y carga")}</button>
    </div>
    {msg && <div className="module-foot" role="status">{msg}</div>}
    {history.length > 0 && <>
      <div className="speed-hist-head"><b>{L("Speed history (this PC only)", "Historial de velocidad (solo esta PC)")}</b>
        <button className="outline" style={{ width: "auto", marginTop: 0 }} onClick={clearHistory}>
          <Trash2 size={13} /> {L("Clear", "Borrar")}</button></div>
      {history.map(h => <div className="speed-hist" key={h.at}>
        <span>{new Date(h.at).toLocaleString()}</span>
        <span>↓ {h.down} Mbps</span><span>↑ {h.up} Mbps</span>
        <span>{h.ping} ms · {L("jitter", "jitter")} {h.jitter} ms</span></div>)}
    </>}
  </section>;
}
