import { useState } from "react";
import { CHAIN_COMBOS, OWN_REGION_PINS, SYSTEM_PROXY_PORTS, T5, bandwidthBudget,
  buildDnsBlocklist, buildTorChain, buildXrayChain, exportProfiles, importProfiles,
  killSwitchProof, recoveryState, scheduleDue, updateChannelUrl, validateSplitRules,
  validateSystemProxy, type SplitRule } from "../lib/methods5";
import type { Lang } from "../lib/enhance2";

// v0.5.7 expansion: system proxy, split-tunnel staging, chains, profiles,
// schedule OFF, bandwidth budget, DNS filter, proof verdict. EN/ES.
export function Methods5Panel({ lang }: { lang: Lang }) {
  const es = lang === "es";
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [port, setPort] = useState<number>(1080);
  const [appPath, setAppPath] = useState("");
  const [mode, setMode] = useState<SplitRule["mode"]>("bypass");
  const [consent, setConsent] = useState(false);
  const [schedOn, setSchedOn] = useState(false);
  const [schedTime, setSchedTime] = useState("09:00");
  const d = () => (window as any).wickedDesktop;
  const needExe = () => setMsg(es ? "Necesita la app de escritorio (EXE) actual." : "Needs the current desktop app (EXE). Nothing changed.");

  async function sysProxy(action: "on" | "off" | "status") {
    const v = validateSystemProxy(port, "socks5");
    if (action === "on" && !v.ok) { setMsg(v.error); return; }
    if (!d()?.systemProxy) return needExe();
    setBusy(true);
    try {
      const r = await d().systemProxy(action, port, "socks5");
      setMsg(`system-proxy: ${r?.detail ?? r?.errorCode ?? "unknown"}${action === "on" && r?.success
        ? (es ? " — apps que ignoran el proxy del sistema NO están cubiertas." : " — apps ignoring system proxy are NOT covered.") : ""}`);
    } catch { setMsg("Service unavailable — nothing changed."); }
    finally { setBusy(false); }
  }
  async function split() {
    const v = validateSplitRules([{ app: appPath.trim(), mode }]);
    if (!v.ok) { setMsg(v.error); return; }
    if (!d()?.splitApply) return needExe();
    setBusy(true);
    try {
      const r = await d().splitApply(JSON.stringify({ consent, rules: v.rules }));
      setMsg(`split: ${r?.detail ?? r?.errorCode ?? "unknown"} — ${es ? "experimental, prueba requerida" : "experimental, proof required; staged ≠ enforced"}`);
    } catch { setMsg("Service unavailable — nothing applied."); }
    finally { setBusy(false); }
  }
  function tools() {
    const chain = buildTorChain(1080); const x = buildXrayChain("hop1", "hop2");
    const prof = exportProfiles([{ name: "Home", kind: "wireguard", password: "x" }]);
    const imp = importProfiles(prof.json);
    const due = scheduleDue(schedOn, schedTime, new Date(), "");
    const bw = bandwidthBudget(50_000_000, 10, 60);
    const dns = buildDnsBlocklist(["ads.example.com", "tracker.example.net", "bad domain"]);
    const ks = killSwitchProof({});
    const rec = recoveryState({ wasConnected: false });
    setMsg([
      chain.ok ? `Tor chain: ${chain.torrc.join(" · ")}` : chain.error,
      x.ok ? `Xray chain: ${x.note}` : x.error,
      `Profiles export ${prof.count} (secrets stripped), import ${imp.ok ? imp.profiles.length : 0}`,
      `${es ? "Programado" : "Scheduled"}: ${schedOn ? (due ? "due" : "not due") : "OFF"}`,
      bw.ok ? `Bandwidth budget over: ${bw.over}` : bw.error,
      `DNS blocklist: ${dns.count} domains`,
      `Kill-switch proof: ${ks.verdict} (missing ${ks.missing.length})`,
      `Recovery: ${rec.action} · Update: ${updateChannelUrl("stable")}`,
      `${es ? "Regiones propias (no activas)" : "Own regions (not live)"}: ${OWN_REGION_PINS.length} pins`,
    ].join(" · "));
  }
  return <section className="module" aria-label={T5.title[es ? 1 : 0]}>
    <div className="module-title"><div><h2>{T5.title[es ? 1 : 0]} v0.5.7</h2>
      <p>{es ? "Proxy del sistema, túnel dividido, cadenas multi-hop y más. Todo OFF/consentimiento por defecto."
        : "System proxy, split-tunnel, multi-hop chains and more. Everything OFF/consent by default."}</p></div>
      <span className="data-tag">v0.5.7</span></div>
    <div className="setting-row"><div><b>{T5.sysProxy[es ? 1 : 0]}</b>
      <small>SOCKS5 127.0.0.1 port; original Windows settings restored on off.</small></div>
      <select aria-label="System proxy port" value={port} onChange={e => setPort(Number(e.target.value))}>
        {SYSTEM_PROXY_PORTS.map(p => <option key={p} value={p}>{p}</option>)}</select>
      <button className="outline" disabled={busy} onClick={() => sysProxy("on")}>On</button>
      <button className="outline" disabled={busy} onClick={() => sysProxy("off")}>Off / restore</button>
      <button className="outline" disabled={busy} onClick={() => sysProxy("status")}>Status</button></div>
    <div className="setting-row"><div><b>{T5.split[es ? 1 : 0]}</b>
      <small>{es ? "Ruta completa .exe; experimental." : "Full .exe path; experimental WFP, staged until proof."}</small></div>
      <input aria-label="App exe path" placeholder={"C:\\Apps\\game.exe"} value={appPath}
        onChange={e => setAppPath(e.target.value)} />
      <select aria-label="Split mode" value={mode} onChange={e => setMode(e.target.value as SplitRule["mode"])}>
        <option value="tunnel">tunnel</option><option value="bypass">bypass</option><option value="block">block</option></select>
      <label><input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)} />
        {es ? " Acepto experimental" : " I accept experimental"}</label>
      <button className="outline" disabled={busy} onClick={split}>Apply</button></div>
    <div className="setting-row"><div><b>{T5.chain[es ? 1 : 0]}</b>
      <small>{CHAIN_COMBOS.map(c => c.label).join(" · ")}</small></div></div>
    <div className="setting-row"><div><b>{T5.schedule[es ? 1 : 0]}</b>
      <small>{es ? "Nunca automático sin activar." : "Never automatic unless you turn it on."}</small></div>
      <button className={schedOn ? "switch-control on" : "switch-control"} aria-pressed={schedOn}
        aria-label="Toggle scheduled connect" onClick={() => setSchedOn(v => !v)}><i /></button>
      <input aria-label="Schedule time" type="time" value={schedTime} onChange={e => setSchedTime(e.target.value)} /></div>
    <button className="outline" disabled={busy} onClick={tools}>
      {es ? "Probar herramientas v0.5.7" : "Run v0.5.7 tools check"}</button>
    {msg && <p role="status">{msg}</p>}
  </section>;
}
