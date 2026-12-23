import { useRef, useState } from "react";
import { FREE_TUNNELS, FREE_TUNNEL_FALLBACK, TUNNEL_GROUPS, REDISTRIBUTION_WARNING, CONNECTION_PRIORITY, ENGINE_ARCHITECTURE, validateImport, t14, type FreeTunnel } from "../lib/freetunnels";
import { parseAppsDetect } from "../lib/engines";
import { tunnelHealth, t15 } from "../lib/health";
import { IP_LOOKUP_ENDPOINTS, parseIpLookup, type IpInfo } from "../lib/ipmap";
import type { Lang } from "../lib/enhance2";

// v0.5.3: every free tunnel is a real, clickable path — import+connect via
// bundled engines, start bundled Tor, drive official WARP, detect official
// apps, home-server wizard, or official-page guide. No dead buttons.
export function FreeConnectPanel({ lang, onGoSettings }: { lang: Lang; onGoSettings: () => void }) {
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState("");
  const [openSteps, setOpenSteps] = useState<string>("");
  const [keys, setKeys] = useState<Record<string, string>>({});
  const [beforeIp, setBeforeIp] = useState<IpInfo | null>(null);
  const [health, setHealth] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const pending = useRef<FreeTunnel | null>(null);

  const bridge = () => window.wickedDesktop as any;
  const killOptIn = () => { try { return localStorage.getItem("wicked.killSwitchOptIn") === "1"; } catch { return false; } };

  const importFile = async (f: File) => {
    const tunnel = pending.current;
    setBusy(tunnel?.id ?? "import"); setMsg("");
    try {
      const text = await f.text();
      const v = validateImport(text);
      if (!v.ok) throw new Error(v.detail);
      if (!v.connectVia) { setMsg(v.detail); return; }
      const d = bridge();
      // v0.5.5 proxy engines: connectVia "proxyStart:<kind>".
      const proxyKind = v.connectVia.startsWith("proxyStart:") ? v.connectVia.slice(11) : null;
      const fn = proxyKind ? d?.proxyStart : d?.[v.connectVia];
      if (!fn) throw new Error("Desktop service bridge unavailable — install the current EXE. No tunnel is active.");
      const r: any = proxyKind ? await fn(proxyKind, text.trim())
        : v.connectVia === "connectWireGuard" ? await fn(text, killOptIn()) : await fn(text);
      if (r && r.success === false)
        throw new Error(`Service refused (${r.errorCode || "unknown"}). No tunnel is active — check the config is fresh and UDP/TCP isn't blocked.`);
      setMsg(`${v.detail} ${r?.detail ?? ""} Watch the status above — Connected only after a real handshake, then check your IP on the map.`);
    } catch (e: any) { setMsg(e?.message || "Import failed. No tunnel is active."); }
    finally { setBusy(""); pending.current = null; }
  };

  const call = async (id: string, fnName: string, okMsg: (r: any) => string) => {
    setBusy(id); setMsg("");
    try {
      const fn = bridge()?.[fnName];
      if (!fn) throw new Error("That bridge is unavailable in this build — install the current EXE.");
      const r: any = await fn();
      if (r && r.success === false) throw new Error(`Service refused (${r.errorCode || "unknown"}). Nothing was faked.`);
      setMsg(okMsg(r));
    } catch (e: any) { setMsg(e?.message || "Failed — nothing was faked."); }
    finally { setBusy(""); }
  };

  // v0.8 one-tap keyless WARP: the main process registers a device with
  // Cloudflare (no account), builds a personal WireGuard profile and connects
  // it through the same service path as any other tunnel. Nothing to import.
  const warpWg = async (t: FreeTunnel) => {
    setBusy(t.id); setMsg("");
    try {
      const fn = bridge()?.warpWgConnect;
      if (!fn) throw new Error("One-tap WARP needs the current EXE — this build has no warpWgConnect bridge. Use the official WARP app meanwhile.");
      const r: any = await fn(killOptIn());
      if (r && r.success === false)
        throw new Error(`WARP setup failed (${r.errorCode || "unknown"}): ${r.detail || ""} Nothing was faked.`);
      setMsg(`Keyless WARP: ${r?.detail || r?.status?.phase || "connecting"} — watch the status above; Connected only after a real handshake, then check your IP on the map.`);
    } catch (e: any) { setMsg(e?.message || "WARP setup failed — nothing was faked."); }
    finally { setBusy(""); }
  };

  const detect = async (t: FreeTunnel) => {
    setBusy(t.id); setMsg("");
    try {
      const fn = bridge()?.appsDetect;
      if (!fn) throw new Error("Detection bridge unavailable — install the current EXE, or use the official page link.");
      const r: any = await fn();
      const found = parseAppsDetect(r?.detail ?? "").find(a => a.id === (t.detectId ?? t.id));
      setMsg(found?.installed
        ? `${t.name} official app is installed — open it and connect there. Wicked never drives or resells it.`
        : `${t.name} not found in fixed install paths (portable/per-user installs aren't seen) — get it from the official page link, install, then detect again.`);
    } catch (e: any) { setMsg(e?.message || "Detection failed."); }
    finally { setBusy(""); }
  };

  const validateKey = async (t: FreeTunnel) => {
    // v0.5.5: Connect actually starts the bundled proxy engine.
    const text = (keys[t.id] ?? "").trim();
    const v = validateImport(text);
    if (!v.ok || !v.connectVia) { setMsg(v.detail); return; }
    setBusy(t.id); setMsg("");
    try {
      const d = bridge();
      const proxyKind = v.connectVia.startsWith("proxyStart:") ? v.connectVia.slice(11) : null;
      const fn = proxyKind ? d?.proxyStart : d?.[v.connectVia];
      if (!fn) throw new Error("Desktop service bridge unavailable — install the current EXE. Nothing is connected.");
      const r: any = proxyKind ? await fn(proxyKind, text) : await fn(text);
      if (r && r.success === false)
        throw new Error(`Service refused (${r.errorCode || "unknown"}): ${r.detail || ""} Nothing was faked — check the link/server and that the engine is bundled (Settings → Methods).`);
      setKeys(k => ({ ...k, [t.id]: "" })); // don't keep secrets sitting in the UI
      setMsg(`${v.detail} Engine state: ${r?.detail || "starting"}. Point your app/browser at the SOCKS5 address, then run the IP health check above.`);
    } catch (e: any) { setMsg(e?.message || "Connect failed — nothing was faked."); }
    finally { setBusy(""); }
  };

  const lookupIp = async (): Promise<IpInfo> => {
    for (const ep of IP_LOOKUP_ENDPOINTS) {
      try {
        const r = await fetch(ep.url, { cache: "no-store" });
        const info = parseIpLookup(await r.json(), ep.id);
        if (info) return info;
      } catch { /* try next endpoint */ }
    }
    throw new Error("IP lookup failed on both services — verdict unknown, nothing faked.");
  };
  const saveBefore = async () => {
    setBusy("health"); setHealth("");
    try { const info = await lookupIp(); setBeforeIp(info);
      setHealth(`Before IP saved: ${info.ip} (${info.city}, ${info.country}). Now connect a tunnel, then press check.`);
    } catch (e: any) { setHealth(e?.message || "Lookup failed."); }
    finally { setBusy(""); }
  };
  const checkHealth = async () => {
    setBusy("health"); setHealth("");
    try { const after = await lookupIp();
      const v = tunnelHealth({ beforeIp: beforeIp?.ip ?? null, afterIp: after.ip, afterCountry: after.country });
      setHealth(`${v.verdict.toUpperCase()}: ${v.lines.join(" ")}`);
    } catch (e: any) { setHealth(e?.message || "Lookup failed — verdict unknown."); }
    finally { setBusy(""); }
  };

  const actions = (t: FreeTunnel) => {
    const busyAll = busy !== "";
    switch (t.action) {
      case "wg-import": case "ovpn-import": case "awg-import":
        return <button className="outline" disabled={busyAll}
          onClick={() => { pending.current = t; fileRef.current?.click(); }}>
          {busy === t.id ? "Working…" : t14(lang, "importBtn")}</button>;
      case "key-import":
        return <span>
          <input value={keys[t.id] ?? ""} aria-label={`${t.name} key`} placeholder="ss://… / vless://…"
            onChange={e => setKeys(k => ({ ...k, [t.id]: e.target.value }))} style={{ maxWidth: 220 }} />
          <button className="outline" disabled={busyAll} onClick={() => validateKey(t)}>{t14(lang, "pasteBtn")}</button>
        </span>;
      case "tor":
        return <span>
          <button className="outline" disabled={busyAll} onClick={() => void call(t.id, "torStart",
            r => `Tor: ${r?.detail || "starting"} — ready only at Bootstrapped 100%. Browser proxy SOCKS5h 127.0.0.1:9050.`)}>{t14(lang, "startTor")}</button>
          <button className="outline" disabled={busyAll} onClick={() => void call(t.id, "torStop",
            r => `Tor stopped: ${r?.detail || "ok"}.`)}>{t14(lang, "stopTor")}</button>
        </span>;
      case "warp":
        return <span>
          <button className="outline" disabled={busyAll} onClick={() => void call(t.id, "warpConnect",
            r => `WARP: ${r?.detail || "connect requested via official warp-cli"} — verify on the IP map; WARP is not a privacy VPN.`)}>{t14(lang, "warpConnect")}</button>
          <button className="outline" disabled={busyAll} onClick={() => void call(t.id, "warpDisconnect",
            r => `WARP disconnected: ${r?.detail || "ok"}.`)}>{t14(lang, "warpDisconnect")}</button>
        </span>;
      case "warp-wg":
        return <button className="outline" disabled={busyAll} onClick={() => void warpWg(t)}>
          {busy === t.id ? "Working…" : (lang === "es" ? "Conectar (1 toque)" : "Connect (1-tap)")}</button>;
      case "detect":
        return <button className="outline" disabled={busyAll} onClick={() => void detect(t)}>
          {busy === t.id ? "Working…" : t14(lang, "detect")}</button>;
      case "home":
        return <button className="outline" onClick={onGoSettings}>{t14(lang, "homeBtn")}</button>;
      case "guide":
        return <span>
          <button className="outline" aria-expanded={openSteps === t.id}
            onClick={() => setOpenSteps(openSteps === t.id ? "" : t.id)}>{t14(lang, "stepsBtn")}</button>
          {t.detectId && <button className="outline" disabled={busyAll} onClick={() => void detect(t)}>
            {busy === t.id ? "Working…" : t14(lang, "detect")}</button>}
        </span>;
    }
  };

  return <div className="free-connect" role="region" aria-label={t14(lang, "title")}>
    <b>{t14(lang, "title")} ({FREE_TUNNELS.length})</b>
    <small>{t14(lang, "note")}</small>
    <small>{t14(lang, "fallback")}: {FREE_TUNNEL_FALLBACK.slice(0, 8).join(" → ")} → …</small>
    <small role="alert">⚠️ {REDISTRIBUTION_WARNING}</small>
    <small>{ENGINE_ARCHITECTURE}</small>
    <small><b>Priority:</b> {CONNECTION_PRIORITY.map(p => `${p.n}. ${p.label}`).join("  ")}</small>
    <div className="free-option"><span>
      <b>{t15(lang, "health")}</b>
      <small>{t15(lang, "note")}</small>
      {health && <small role="status">{health}</small>}
    </span><span>
      <button className="outline" disabled={busy !== ""} onClick={() => void saveBefore()}>{busy === "health" ? t15(lang, "probing") : t15(lang, "saveBefore")}</button>
      <button className="outline" disabled={busy !== ""} onClick={() => void checkHealth()}>{busy === "health" ? t15(lang, "probing") : t15(lang, "checkNow")}</button>
    </span></div>
    {TUNNEL_GROUPS.map(g => <div key={g.id}>
      <b>{lang === "es" ? g.titleEs : g.title} ({FREE_TUNNELS.filter(t => t.group === g.id).length})</b>
      <small style={{ display: "block", opacity: .8 }}>{g.note}</small>
    {FREE_TUNNELS.filter(t => t.group === g.id).sort((a, b) => a.rank - b.rank).map(t => <div key={t.id} className="free-option">
      <span>
        <b>#{t.rank} {t.name}</b>
        <small>{t14(lang, "free")}: {t.free}</small>
        <small>{t14(lang, "limits")}: {t.limits}</small>
        {t.warning && <small role="alert">⚠️ {t.warning}</small>}
        {(openSteps === t.id || t.action !== "guide") && <small>{t.steps}</small>}
        <a href={t.url} target="_blank" rel="noreferrer">{t14(lang, "official")} ↗</a>
      </span>
      <span>{actions(t)}{t.detectId && t.action !== "guide" && <button className="outline" disabled={busy !== ""} onClick={() => void detect(t)}>{t14(lang, "detect")}</button>}</span>
    </div>)}
    </div>)}
    <input ref={fileRef} type="file" accept=".conf,.ovpn,text/plain" hidden aria-label="Tunnel config file"
      onChange={e => { const f = e.target.files?.[0]; if (f) void importFile(f); e.target.value = ""; }} />
    {msg && <small role="status">{msg}</small>}
  </div>;
}
