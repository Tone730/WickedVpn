import { useMemo, useState } from "react";
import { EyeOff, ShieldAlert } from "lucide-react";
import type { Lang } from "../lib/enhance2";
import { FREE_TUNNEL_SOURCES, HARDENING_CHECKS, hardeningScore, t11 } from "../lib/hardening";
import { DEFAULT_STACK, HIDE_METHODS, LOCAL_ENDPOINTS, TOR_BUNDLE_PLAN, WARP_COMMANDS,
  buildStack, generateDnscryptToml, generateTorrc, parseWarpStatus, t10,
  validateBridgeLine, validateOnionAddress } from "../lib/layers";
import { BRIDGE_PRESETS, DETECTABLE_APPS, ENGINE_PINS, parseAppsDetect,
  parseEnginesStatus, parseWarpActionResult, t12, validateBridgeLines } from "../lib/engines";

export function LayersPanel({ lang }: { lang: Lang }) {
  const [stack, setStack] = useState<string[]>(DEFAULT_STACK);
  const [bridge, setBridge] = useState("");
  const [bridges, setBridges] = useState("");
  const [detectMsg, setDetectMsg] = useState("");
  const bridgesCheck = bridges.trim() ? validateBridgeLines(bridges) : null;
  const layerCallArg = async (fn: string, arg?: string) => {
    const d = window.wickedDesktop as any;
    if (!d?.[fn]) { setServiceMsg("Desktop service bridge unavailable — install the EXE."); return null; }
    try { const r = await d[fn](arg); setServiceMsg(`${r.command}: ${r.detail ?? r.errorCode ?? (r.success ? "ok" : "failed")}`); return r; }
    catch { setServiceMsg("Service unavailable — is Wicked Core running?"); return null; }
  };
  const [onion, setOnion] = useState("");
  const [warpOut, setWarpOut] = useState("");
  const [serviceMsg, setServiceMsg] = useState("");
  const [proven, setProven] = useState<string[]>([]);
  const hardening = useMemo(() => hardeningScore(proven), [proven]);
  const layerCall = async (fn: string) => {
    const d = window.wickedDesktop as any;
    if (!d?.[fn]) { setServiceMsg("Desktop service bridge unavailable — install the EXE."); return; }
    try { const r = await d[fn](); setServiceMsg(`${r.command}: ${r.detail ?? r.errorCode ?? (r.success ? "ok" : "failed")}`); }
    catch { setServiceMsg("Service unavailable — is Wicked Core running?"); }
  };
  const verdict = useMemo(() => buildStack(stack), [stack]);
  const bridgeCheck = bridge.trim() ? validateBridgeLine(bridge) : null;
  const onionCheck = onion.trim() ? validateOnionAddress(onion) : null;
  const warp = warpOut.trim() ? parseWarpStatus(warpOut) : null;
  const torrc = useMemo(() => generateTorrc({ bridges: bridge.trim() && bridgeCheck?.ok ? [bridge] : [] }), [bridge, bridgeCheck?.ok]);
  const toggle = (id: string) => setStack(s => s.includes(id) ? s.filter(x => x !== id) : [...s, id]);
  return <section className="panel" aria-label={t10(lang, "title")}>
    <h2><EyeOff size={16}/> {t10(lang, "title")}</h2>
    <p className="muted">{t10(lang, "honest")}</p>
    <ul>{HIDE_METHODS.map(m => <li key={m.id}><b>{m.name}</b> — {m.status} · speed cost {m.speedCost}
      {" · "}{m.sellable ? t10(lang, "sellable") : t10(lang, "ownUse")}<br/>
      <span>{m.hidesIpFrom}</span><br/><span className="muted">{m.how}</span><br/>
      <span className="muted"><ShieldAlert size={12}/> {m.tos}</span>{" "}
      <a href={m.url} target="_blank" rel="noreferrer">Official page ↗</a></li>)}</ul>
    <h3>{t10(lang, "stack")}</h3>
    {HIDE_METHODS.map(m => <label key={m.id} style={{ display: "block" }}>
      <input type="checkbox" checked={stack.includes(m.id)} onChange={() => toggle(m.id)}/> {m.name}</label>)}
    <p role="status">Anonymity {verdict.anonymityEstimate}/100 ({t10(lang, "estimate")}) · speed: {verdict.speedLabel}
      {" · "}{verdict.sellable ? t10(lang, "sellable") : t10(lang, "ownUse")}</p>
    {verdict.errors.map(e => <p key={e} role="alert">⛔ {e}</p>)}
    {verdict.warnings.map(w => <p key={w} className="muted">⚠️ {w}</p>)}
    <ol>{verdict.steps.map(s => <li key={s}>{s}</li>)}</ol>
    <h3>{t10(lang, "bridges")}</h3>
    <input value={bridge} onChange={e => setBridge(e.target.value)} size={60}
      placeholder="obfs4 1.2.3.4:443 FINGERPRINT cert=… iat-mode=0" aria-label={t10(lang, "bridges")}/>
    {bridgeCheck && <p role="status">{bridgeCheck.ok ? `✅ ${bridgeCheck.transport} bridge looks valid` : `⛔ ${bridgeCheck.errors.join("; ")}`}
      {bridgeCheck.warnings.map(w => <span key={w} className="muted"> ⚠️ {w}</span>)}</p>}
    <details><summary>Generated torrc (client only)</summary><pre>{torrc.torrc}</pre></details>
    <details><summary>Tor bundle plan (official tor.exe, signature-verified)</summary>
      <ol>{TOR_BUNDLE_PLAN.map(s => <li key={s}>{s}</li>)}</ol></details>
    <h3>{t10(lang, "onion")}</h3>
    <input value={onion} onChange={e => setOnion(e.target.value)} size={60}
      placeholder="….onion" aria-label={t10(lang, "onion")}/>
    {onionCheck && <p role="status">{onionCheck.ok ? "✅ v3 onion address" : `⛔ ${onionCheck.errors.join("; ")}`}</p>}
    <h3>{t10(lang, "warp")}</h3>
    <p className="muted">Run <code>{WARP_COMMANDS.status}</code> in the official client and paste the output. {WARP_COMMANDS.note}</p>
    <textarea value={warpOut} onChange={e => setWarpOut(e.target.value)} rows={3} cols={60}
      placeholder="Status update: Connected" aria-label={t10(lang, "warp")}/>
    {warp && <p role="status">{warp.state} — {warp.note}</p>}
    <h3>{t11(lang, "tor")} · {t11(lang, "warp")}</h3>
    <p className="muted">Service controls: Tor ready only at Bootstrapped 100% (SOCKS 127.0.0.1:9050);
      WARP is official-client detection only, never bundled or resold.</p>
    <button onClick={() => layerCall("torStart")}>{t11(lang, "startTor")}</button>{" "}
    <button onClick={() => layerCall("torStatus")}>{t11(lang, "checkTor")}</button>{" "}
    <button onClick={() => layerCall("torStop")}>{t11(lang, "stopTor")}</button>{" "}
    <button onClick={() => layerCall("warpStatus")}>{t11(lang, "checkWarp")}</button>
    {serviceMsg && <p role="status">{serviceMsg}</p>}
    <h3>{t12(lang, "title")}</h3>
    <p className="muted">{t12(lang, "honest")}</p>
    <h4>{t12(lang, "bridges")}</h4>
    <ul>{BRIDGE_PRESETS.map(b => <li key={b.id}><b>{b.name}</b><br/>
      <span className="muted">{b.how}</span>{" "}
      <a href={b.url} target="_blank" rel="noreferrer">Get bridge lines ↗</a></li>)}</ul>
    <textarea value={bridges} onChange={e => setBridges(e.target.value)} rows={4} cols={60}
      placeholder={"snowflake 192.0.2.3:80 FINGERPRINT …\nobfs4 1.2.3.4:443 FINGERPRINT cert=… iat-mode=0"}
      aria-label={t12(lang, "bridges")}/>
    {bridgesCheck && <p role="status">{bridgesCheck.ok
      ? `✅ ${bridgesCheck.lines.length} bridge line(s): ${bridgesCheck.transports.join(", ")}`
      : `⛔ ${bridgesCheck.errors.join("; ")}`}
      {bridgesCheck.warnings.map(w => <span key={w} className="muted"> ⚠️ {w}</span>)}</p>}
    <button onClick={() => bridgesCheck?.ok
      ? layerCallArg("torStartBridges", bridges)
      : setServiceMsg("Paste valid Tor bridge lines first (get them from the official bridges page above) — then this starts bundled Tor with them. Nothing was started.")}>{t12(lang, "startBridges")}</button>
    <h4>WARP</h4>
    <button onClick={async () => { const r = await layerCallArg("warpConnect");
      if (r?.detail) setDetectMsg(parseWarpActionResult(r.detail).note); }}>{t12(lang, "warpConnect")}</button>{" "}
    <button onClick={async () => { const r = await layerCallArg("warpDisconnect");
      if (r?.detail) setDetectMsg(parseWarpActionResult(r.detail).note); }}>{t12(lang, "warpDisconnect")}</button>
    <h4>Psiphon / Lantern</h4>
    <ul>{DETECTABLE_APPS.map(a => <li key={a.id}><b>{a.name}</b><br/>
      <span className="muted">{a.note}</span>{" "}
      <a href={a.url} target="_blank" rel="noreferrer">Official page ↗</a></li>)}</ul>
    <button onClick={async () => { const r = await layerCallArg("appsDetect");
      if (r?.detail) setDetectMsg(parseAppsDetect(r.detail)
        .map(a => `${a.id}: ${a.installed ? "installed (official app)" : "not found in fixed paths"}`).join(" · ")); }}>
      {t12(lang, "detectApps")}</button>
    <h4>{t12(lang, "engines")}</h4>
    <ul>{ENGINE_PINS.map(e => <li key={e.id}><b>{e.name}</b> {e.version} · {e.license}
      {" · SOCKS 127.0.0.1:"}{e.socksPort}<br/><span className="muted">{e.configKind}. {e.note}</span></li>)}</ul>
    <button onClick={async () => { const r = await layerCallArg("enginesStatus");
      if (r?.detail) setDetectMsg(parseEnginesStatus(r.detail)
        .map(e => `${e.id}: ${e.bundled ? "bundled" : "missing (re-paste workflow + reinstall)"}`).join(" · ")); }}>
      {t12(lang, "checkEngines")}</button>
    {detectMsg && <p role="status">{detectMsg}</p>}
    <h3>{t11(lang, "sources")}</h3>
    <ul>{FREE_TUNNEL_SOURCES.map(s => <li key={s.id}><b>{s.name}</b> — {s.kind}
      {" · "}{s.sellable ? t11(lang, "sellable") : t11(lang, "ownUse")}
      {s.officialClientOnly ? " · official app only" : ""}<br/>
      <span className="muted">{s.catchNote}</span>{" "}
      <a href={s.url} target="_blank" rel="noreferrer">Official page ↗</a></li>)}</ul>
    <h3>{t11(lang, "hardening")}: {hardening.score}/{hardening.max}</h3>
    {HARDENING_CHECKS.map(c => <label key={c.id} style={{ display: "block" }}>
      <input type="checkbox" checked={proven.includes(c.id)}
        onChange={() => setProven(p => p.includes(c.id) ? p.filter(x => x !== c.id) : [...p, c.id])}/>
      {" "}{c.label} (+{c.points})<br/><span className="muted">{c.how}</span></label>)}
    <details><summary>Local anonymity endpoints + DNSCrypt config</summary>
      <ul>{LOCAL_ENDPOINTS.map(e => <li key={e.id}><b>{e.name}</b> {e.protocol}://{e.host}:{e.port} — {e.note}</li>)}</ul>
      <pre>{generateDnscryptToml().toml}</pre></details>
  </section>;
}
