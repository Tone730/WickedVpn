import { useCallback, useEffect, useRef, useState } from "react";
import { Gauge, MapPin, ShieldCheck } from "lucide-react";
import type { Lang } from "../lib/enhance2";
import { LOCATION_COORDS } from "../lib/enhance3";
import { LAND_DOTS, projectMap, mapArc } from "../lib/worldmap";
import { FREE_LOCATIONS, FREE_LOCATION_PROVIDERS, FREE_LOCATION_NOTE, NO_PIN_FREE, locationsByProvider, type FreeLocation } from "../lib/freelocations";
import { easeZoom, motionEnabled } from "../lib/vfx";
import { MaskedIp, useReveal } from "./MaskedIp";
import { exitIsRealIp } from "../lib/ip-privacy";
import { IP_LOOKUP_ENDPOINTS, IP_LOOKUP_PRIVACY_NOTE, parseIpLookup, pinFor,
  ipHideVerdict, locationMatch, privacyVerdict, fastestServer, speedTuning,
  EXTRA_METHODS, parseProxyUri, t7, type IpInfo } from "../lib/ipmap";

type Loc = { id: string; city: string; country: string; latency: number; load: number; sample: boolean };
const loadInfo = (key: string): IpInfo | null => {
  try { const v = JSON.parse(localStorage.getItem(key) || "null"); return v && v.ip ? v : null; } catch { return null; }
};

export function IpMapPanel({ lang, phase, locations, selected, onSelect, simpleActive, simple }: {
  lang: Lang; phase: string; locations: Loc[]; selected: string; onSelect: (l: any) => void; simpleActive?: string; simple?: boolean;
}) {
  const connected = phase === "connected" || Boolean(simpleActive);
  const [before, setBefore] = useState<IpInfo | null>(() => loadInfo("wicked.ipBefore"));
  const [after, setAfter] = useState<IpInfo | null>(() => loadInfo("wicked.ipAfter"));
  const [auto, setAuto] = useState(() => localStorage.getItem("wicked.ipAutoCheck") === "1"); // OFF by default
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [uri, setUri] = useState("");
  const [zoom, setZoom] = useState(1);
  const [zoomTarget, setZoomTarget] = useState(1);
  const zoomRef = useRef(1);
  const animateZoom = useCallback((to: number) => {
    setZoomTarget(to);
    const reduced = !motionEnabled(document.documentElement.dataset.motion !== "off",
      window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    if (reduced) { zoomRef.current = to; setZoom(to); return; }
    const from = zoomRef.current, start = performance.now();
    const tick = (now: number) => { const t = (now - start) / 650;
      const v = easeZoom(from, to, t); zoomRef.current = v; setZoom(v);
      if (t < 1) requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  }, []);
  const [provider, setProvider] = useState("all");
  const [realRevealed, toggleRealReveal] = useReveal(); // v0.8.6 real IP/location hidden until click
  const [copied, setCopied] = useState(false);
  const [pickedFree, setPickedFree] = useState<FreeLocation | null>(null); // 1 = whole world, offline landmass map (no tiles)
  const prevPhase = useRef(phase);

  const check = useCallback(async () => {
    setBusy(true); setMsg("");
    for (const ep of IP_LOOKUP_ENDPOINTS) {
      try {
        const r = await fetch(ep.url, { cache: "no-store" });
        if (!r.ok) continue;
        const info = parseIpLookup(await r.json(), ep.id);
        if (!info) continue;
        if (connected) { setAfter(info); localStorage.setItem("wicked.ipAfter", JSON.stringify(info)); }
        else { setBefore(info); setAfter(info);
          localStorage.setItem("wicked.ipBefore", JSON.stringify(info));
          localStorage.setItem("wicked.ipAfter", JSON.stringify(info)); }
        setMsg(`Checked via ${ep.note} at ${new Date(info.at).toLocaleTimeString()}.`);
        setBusy(false); return;
      } catch { /* try next endpoint */ }
    }
    setMsg("IP lookup failed (offline or service down) — location unknown, nothing faked.");
    setBusy(false);
  }, [connected]);

  // Auto-check only if user turned it ON; fires on connect/disconnect change.
  useEffect(() => {
    if (auto && prevPhase.current !== phase && (phase === "connected" || phase === "disconnected")) void check();
    prevPhase.current = phase;
  }, [phase, auto, check]);

  // Mullvad-style: zoom into the exit pin on connect, back out on disconnect.
  useEffect(() => { animateZoom(connected ? 3 : 1); }, [connected, animateZoom]);
  useEffect(() => {
    const onIp = () => { setBefore(loadInfo("wicked.ipBefore")); setAfter(loadInfo("wicked.ipAfter")); animateZoom(3); };
    window.addEventListener("wicked-ip", onIp);
    return () => window.removeEventListener("wicked-ip", onIp);
  }, [animateZoom]);

  // v0.8.5: a before-IP equal to the exit IP while connected was captured
  // after connect — it is the exit, not the real IP. Never label it real.
  const realBefore = connected && before && after && before.ip === after.ip ? null : before;
  const verdict = ipHideVerdict(realBefore, after, connected);
  const picked = locations.find(l => `${l.city}, ${l.country}` === selected) ?? null;
  const match = locationMatch(after, picked);
  const leakStatus = (name: string) => {
    try { const r = JSON.parse(localStorage.getItem("wicked.leakResults") || "[]");
      return Array.isArray(r) ? (r.find((x: any) => x.check === name)?.status ?? "not-run") : "not-run"; }
    catch { return "not-run"; }
  };
  const privacy = privacyVerdict({ ip: verdict.verdict, dns: leakStatus("dns"),
    webrtc: leakStatus("webrtc"), ipv6: leakStatus("ipv6"), killSwitchProven: false });
  const fast = fastestServer(locations.map(l => ({ ...l, latencyMs: l.latency, loadPct: l.load })));
  const tuning = speedTuning({ nat: true });
  const uriResult = uri.trim() ? parseProxyUri(uri) : null;
  const bPin = realBefore ? pinFor(realBefore) : null, aPin = after ? pinFor(after) : null;
  const pickedCoords = picked ? LOCATION_COORDS[picked.id] : null;
  const pPin = pickedCoords ? projectMap(pickedCoords.lat, pickedCoords.lon) : null;

  return <>
    <section className="module"><div className="module-title"><div>
      <h2><MapPin size={17}/> {t7(lang, "title")}</h2>
      <p>{connected ? "Connected — pin shows where your exit IP is located." : "Not connected — pin shows your real IP location. Connect, then check again to see it move."}</p></div>
      <span className="data-tag">{after && connected && !exitIsRealIp({ connected, exitIp: after.ip, realIp: realBefore?.ip }) ? `EXIT: ${after.city.toUpperCase()}, ${after.countryCode}` : after ? (lang === "es" ? "IP REAL OCULTA" : "REAL IP HIDDEN") : "NOT CHECKED"}</span></div>
      {(() => { const focus = (connected ? aPin ?? pPin : bPin ?? aPin) ?? pPin ?? { x: 50, y: 25 };
        const w = 100 / zoom, h = 50 / zoom;
        const vx = Math.max(0, Math.min(100 - w, focus.x - w / 2));
        const vy = Math.max(0, Math.min(50 - h, focus.y - h / 2));
        return <>
        <svg viewBox={`${vx} ${vy} ${w} ${h}`} role="img" aria-label={t7(lang, "title")}
          style={{ width: "100%", maxHeight: 290, display: "block", background: "radial-gradient(120% 140% at 50% 0%,#101826 0%,#070b12 62%)", borderRadius: 16, border: "1px solid rgba(148,197,255,.14)" }}>
          {LAND_DOTS.map((d,i)=><circle key={i} cx={d.x} cy={d.y} r=".30" fill="rgba(159,199,255,.55)" style={{pointerEvents:"none"}}/>)}
          {locations.filter(l => LOCATION_COORDS[l.id]).map(l => { const c = LOCATION_COORDS[l.id]; const p = projectMap(c.lat, c.lon);
            return <circle key={l.id} className="map-pin" cx={p.x} cy={p.y} r=".75" fill={l.sample ? "none" : "#58a6ff"}
              stroke={l.sample ? "#d29922" : "#58a6ff"} strokeWidth=".3" style={{ cursor: "pointer" }}
              tabIndex={0} role="button" aria-label={`${l.city}, ${l.country}${l.sample ? " (sample)" : ""}`}
              onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelect(l); } }}
              onClick={() => onSelect(l)}><title>{l.city}, {l.country}{l.sample ? " (sample — cannot tunnel)" : " (real)"} — click to select</title></circle>; })}
          {!simple && locationsByProvider(provider).map(l => { const p = projectMap(l.lat, l.lon);
            return <circle key={l.id} cx={p.x} cy={p.y} r=".85" fill="#f778ba" stroke="#fff" strokeWidth=".22"
              style={{ cursor: "pointer" }} onClick={() => setPickedFree(l)}>
              <title>{l.provider} — {l.city}, {l.country} (provider free location, not Wicked) — click</title></circle>; })}
          {bPin && aPin && realBefore!.ip !== after!.ip && <>
            <path d={mapArc(bPin, aPin)} fill="none" stroke="#3fb950" strokeWidth="1.1" opacity=".22" style={{pointerEvents:"none"}}/>
            <path className="map-arc" d={mapArc(bPin, aPin)} fill="none" stroke="#57e389" strokeWidth=".45" strokeDasharray="1.4 1" style={{pointerEvents:"none"}}/></>}
          {pPin && <circle cx={pPin.x} cy={pPin.y} r="1.6" fill="none" stroke="#d29922" strokeWidth=".45">
            <title>Selected: {picked!.city}, {picked!.country}</title></circle>}
          {bPin && <g><circle cx={bPin.x} cy={bPin.y} r="1.15" fill="#8b949e" stroke="#fff" strokeWidth=".25"/>
            <text x={bPin.x + 1.7} y={bPin.y + .8} fontSize="2.3" fill="#fff">{realRevealed ? `${realBefore!.city} (real)` : (lang === "es" ? "Real (oculto)" : "Real (hidden)")}</text></g>}
          {aPin && after!.ip !== realBefore?.ip && <g>
            <circle cx={aPin.x} cy={aPin.y} r="1.9" fill="#3fb950" opacity=".35">
              <animate attributeName="r" values="1.4;2.6;1.4" dur="2s" repeatCount="indefinite"/>
              <animate attributeName="opacity" values=".45;.12;.45" dur="2s" repeatCount="indefinite"/></circle>
            <circle className="map-pulse-ring" cx={aPin.x} cy={aPin.y} r="1.15" fill="none" stroke="#57e389" strokeWidth=".3" style={{pointerEvents:"none"}}/>
            <circle cx={aPin.x} cy={aPin.y} r="1.15" fill="#3fb950" stroke="#fff" strokeWidth=".25"/>
            <text x={aPin.x + 1.7} y={aPin.y + .8} fontSize="2.3" fontWeight="700" fill="#fff"
              stroke="#062b12" strokeWidth=".35" paintOrder="stroke">{after!.city}, {after!.country} ({lang === "es" ? "salida" : "exit"})</text></g>}
        </svg>
        <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 6 }}>
          <button className="outline" style={{ width: "auto", marginTop: 0 }} aria-label="Zoom map in"
            onClick={() => animateZoom(Math.min(4, zoomTarget * 2))}>＋</button>
          <button className="outline" style={{ width: "auto", marginTop: 0 }} aria-label="Zoom map out"
            onClick={() => animateZoom(Math.max(1, zoomTarget / 2))}>－</button>
          <button className="outline" style={{ width: "auto", marginTop: 0 }}
            onClick={() => animateZoom(1)}>{lang === "es" ? "Mundo entero" : "Whole world"}</button>
          <small>{lang === "es"
            ? "Mapa offline (sin mosaicos). ○ muestra = no conecta · ● real · gris = tu IP real · verde = salida"
            : "Offline map (no tiles, no tile-server leak). ○ sample = cannot tunnel · ● real · gray = your real IP · green = exit"}</small>
        </div></>; })()}
      <div className="setting-row"><div><b>{t7(lang, "before")}</b>
        <small>{realBefore
          ? <span onClickCapture={toggleRealReveal}><MaskedIp ip={realBefore.ip} lang={lang} detail={`${realBefore.city}, ${realBefore.region} ${realBefore.country} · ${realBefore.isp}`}/></span>
          : "Not captured while disconnected yet — disconnect and check to save your real IP."}</small></div></div>
      <div className="setting-row"><div><b>{t7(lang, "after")}</b>
        <small>{after
          ? (exitIsRealIp({ connected, exitIp: after.ip, realIp: realBefore?.ip })
            ? <MaskedIp ip={after.ip} lang={lang} detail={`${after.city}, ${after.region} ${after.country} · ${after.isp}`}/>
            : <>{after.ip} · {after.city}, {after.region} {after.country} · {after.isp} {after.asn}{" "}
              <button type="button" className="outline" style={{ width: "auto", marginTop: 0, padding: "2px 10px" }}
                onClick={() => { void navigator.clipboard?.writeText(after.ip).then(() => { setCopied(true); window.setTimeout(() => setCopied(false), 2000); }).catch(() => {}); }}>
                {copied ? (lang === "es" ? "Copiada" : "Copied") : (lang === "es" ? "Copiar IP de salida" : "Copy exit IP")}</button></>)
          : "Not checked yet."}</small></div></div>
      <div className="module-foot"><ShieldCheck size={14}/> <b>{verdict.verdict.toUpperCase()}</b> — {verdict.detail}</div>
      <div className="module-foot"><MapPin size={14}/> {match.detail}</div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
        <button className="primary-action" style={{ width: "auto" }} disabled={busy} onClick={() => void check()}>
          {busy ? "Checking…" : t7(lang, "check")}</button>
        <button className="outline" style={{ width: "auto", marginTop: 0 }} onClick={() => {
          setBefore(null); setAfter(null);
          localStorage.removeItem("wicked.ipBefore"); localStorage.removeItem("wicked.ipAfter");
        }}>Clear saved IPs</button>
      </div>
      <div className="setting-row"><div><b>{t7(lang, "auto")}</b><small>OFF by default. {IP_LOOKUP_PRIVACY_NOTE}</small></div>
        <button className={auto ? "switch-control on" : "switch-control"} aria-pressed={auto}
          aria-label="Toggle auto IP check" onClick={() => setAuto(v => {
            localStorage.setItem("wicked.ipAutoCheck", v ? "0" : "1"); return !v; })}><i/></button></div>
      {msg && <div className="module-foot">{msg}</div>}
      {!simple && <><div className="setting-row"><div><b>{lang === "es" ? "Ubicaciones gratis de proveedores" : "Free provider locations"} ({locationsByProvider(provider).length}/{FREE_LOCATIONS.length})</b>
        <small>{FREE_LOCATION_NOTE}</small></div>
        <select value={provider} aria-label="Filter free locations by provider" onChange={e => setProvider(e.target.value)}>
          <option value="all">{lang === "es" ? "Todos los proveedores" : "All providers"}</option>
          {FREE_LOCATION_PROVIDERS.map(p => <option key={p} value={p}>{p}</option>)}
        </select></div>
      {pickedFree && <div className="module-foot" role="status">
        <b>{pickedFree.provider} — {pickedFree.city}, {pickedFree.country}</b> · {pickedFree.limits}
        {pickedFree.verified ? " · checked on official page 2026-12-22" : " · list reported, check official page"}
        {" "}→ Connect via Overview → Connect → that provider's import/official app. Not a Wicked server; no ping/load faked.</div>}
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8 }}>
        {locationsByProvider(provider).map(l =>
          <button key={l.id} className="outline" style={{ width: "auto", marginTop: 0 }}
            onClick={() => setPickedFree(l)}>{l.provider.split(" ")[0]} · {l.country}</button>)}
      </div>
      {NO_PIN_FREE.map(n => <div className="setting-row" key={n.provider}><div>
        <b>{n.provider}</b><small>{n.detail} (no map pin — location automatic/varies, not invented)</small></div></div>)}
    </>}
      </section>

    {!simple && <><section className="module"><div className="module-title"><div>
      <h2><ShieldCheck size={17}/> {t7(lang, "privacy")} — {privacy.score}/100 ({privacy.grade})</h2>
      <p>Points only for proven checks. Run DNS/WebRTC/IPv6 leak checks in Security to raise the score honestly.</p></div></div>
      {privacy.lines.map(l => <div className="setting-row" key={l}><div><small>{l}</small></div></div>)}
    </section>

    <section className="module"><div className="module-title"><div>
      <h2><Gauge size={17}/> {t7(lang, "speed")}</h2><p>{fast.note}</p></div></div>
      {fast.ranked.slice(0, 5).map((l, i) => <div className="setting-row" key={l.id}>
        <div><b>#{i + 1} {l.city}, {l.country}{l.sample ? " (sample)" : ""}</b>
        <small>{l.latencyMs} ms · {l.loadPct}% load</small></div>
        <button className="outline" style={{ width: "auto", marginTop: 0 }}
          onClick={() => onSelect(locations.find(x => x.id === l.id))}>Select</button></div>)}
      {tuning.notes.map(n => <div className="setting-row" key={n}><div><small>{n}</small></div></div>)}
    </section>

    <section className="module"><div className="module-title"><div>
      <h2>More connection methods</h2>
      <p>Validated imports/preferences — only WireGuard tunnels today, nothing fakes a connection.</p></div></div>
      {EXTRA_METHODS.map(m => <div className="setting-row" key={m.id}>
        <div><b>{m.name}</b><small>{m.transport} · {m.status} — {m.note}</small></div></div>)}
      <label style={{ display: "block", marginTop: 10 }}>VLESS / HYSTERIA2 / TUIC URI
        <input value={uri} aria-label="Proxy URI" placeholder="vless://uuid@host:443?security=reality#name"
          onChange={e => setUri(e.target.value)} style={{ width: "100%" }}/></label>
      {uriResult && <div className="module-foot">{uriResult.ok
        ? `Valid ${uriResult.protocol} → ${uriResult.host}:${uriResult.port} (${uriResult.security}). Engine not bundled yet — config validated only.`
        : `Refused: ${uriResult.error}`}</div>}
    </section>
  </>}
  </>;
}
