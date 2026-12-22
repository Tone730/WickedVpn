import { useState } from "react";
import { EXPAND_CATALOG, RELAY_PORTS, buildSingBoxTuicConfig, classifyCaptivePortal,
  ipv6LeakVerdict, nextFailover, parseNaiveUri, throughputMbps, t17,
  validateRelayUri, type RelayKind } from "../lib/methods4";
import type { Lang } from "../lib/enhance2";

// v0.5.6: wstunnel/chisel/DNSCrypt wired via proxy IPC; TUIC sing-box
// export; expanded catalog; failover OFF default; measured tools.
export function Methods4Panel({ lang }: { lang: Lang }) {
  const es = lang === "es";
  const [kind, setKind] = useState<RelayKind>("wstunnel");
  const [uri, setUri] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [failover, setFailover] = useState(false);
  const [vhKey, setVhKey] = useState("");
  const [vhConsent, setVhConsent] = useState(false);
  const d = () => (window as any).wickedDesktop;
  const check = kind === "dnscrypt" || uri.trim() ? validateRelayUri(kind, uri.trim()) : null;

  async function act(fn: "proxyStart" | "proxyStatus" | "proxyStop") {
    if (fn === "proxyStart" && !check?.ok) { setMsg(check?.detail ?? ""); return; }
    if (!d()?.[fn]) { setMsg(es ? "Necesita la app de escritorio (EXE) actual." : "Needs the current desktop app (EXE). Nothing is connected."); return; }
    setBusy(true);
    try {
      const r = fn === "proxyStart" ? await d().proxyStart(kind, uri.trim()) : await d()[fn](kind);
      setMsg(`${kind}: ${r?.detail ?? r?.errorCode ?? "unknown"}${r?.success && fn === "proxyStart"
        ? ` — ${kind === "dnscrypt" ? "DNS 127.0.0.1:5353" : `SOCKS5 127.0.0.1:${RELAY_PORTS[kind]}`}. ${es ? "Verifica que la IP se mueva." : "Verify IP moves."}` : ""}`);
      if (r?.success && fn === "proxyStart") setUri("");
    } catch { setMsg(es ? "Servicio no disponible — nada conectado." : "Service unavailable — nothing is connected."); }
    finally { setBusy(false); }
  }
  function exportTuic() {
    const v = buildSingBoxTuicConfig(uri.trim());
    if (!v.ok) { setMsg("TUIC: " + v.error); return; }
    const blob = new Blob([JSON.stringify(v.config, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = "wicked-tuic-sing-box.json"; a.click();
    URL.revokeObjectURL(a.href);
    setMsg(`sing-box TUIC config exported → ${v.summary.host}:${v.summary.port} (SOCKS5 127.0.0.1:10814 when you run sing-box). Contains your password — keep it private.`);
    setUri("");
  }
  async function tools() {
    setBusy(true);
    try {
      const t0 = performance.now();
      const r = await fetch("https://speed.cloudflare.com/__down?bytes=1000000", { cache: "no-store" });
      const buf = await r.arrayBuffer();
      const mbps = throughputMbps(buf.byteLength, performance.now() - t0);
      let captive = "unknown";
      try {
        const c = await fetch("https://connectivitycheck.gstatic.com/generate_204", { cache: "no-store" });
        captive = classifyCaptivePortal(c.status, "");
      } catch { captive = "unknown — check manually"; }
      setMsg(`${es ? "Velocidad medida" : "Measured throughput"}: ${mbps ?? "?"} Mbps (1 MB, Cloudflare) · captive: ${captive} · IPv6: ${ipv6LeakVerdict(null, null, null)}`);
    } catch { setMsg(es ? "Medición falló — sin conexión o bloqueado." : "Measurement failed — offline or blocked. Nothing faked."); }
    finally { setBusy(false); }
  }
  async function vh(fn: "vpnhoodProvision" | "vpnhoodConnect" | "vpnhoodStatus" | "disconnect") {
    if (!d()?.[fn]) { setMsg(es ? "Necesita la app de escritorio (EXE) actual." : "Needs the current desktop app (EXE). Nothing is connected."); return; }
    if (fn === "vpnhoodConnect" && !vhConsent) {
      setMsg(es ? "Marca el consentimiento: sin kill switch probado todavía." : "Tick consent first: no proven kill switch yet — same honest model as WireGuard own-tunnel."); return;
    }
    setBusy(true);
    try {
      const r = fn === "vpnhoodProvision" ? await d().vpnhoodProvision(vhKey.trim())
        : fn === "vpnhoodConnect" ? await d().vpnhoodConnect(true) : await d()[fn]();
      setMsg(`VpnHood: ${r?.detail ?? r?.status?.phase ?? r?.errorCode ?? "unknown"}${r?.success && fn === "vpnhoodConnect"
        ? " — verify IP moves (health check) before trusting. Keep Mullvad until benchmark passes." : ""}`);
      if (r?.success && fn === "vpnhoodProvision") setVhKey("");
    } catch { setMsg(es ? "Servicio no disponible — nada conectado." : "Service unavailable — nothing is connected."); }
    finally { setBusy(false); }
  }
  const naive = uri.trim().toLowerCase().startsWith("naive") ? parseNaiveUri(uri.trim()) : null;
  const fo = nextFailover(["wireguard", "wstunnel", "chisel", "tor"],
    [{ id: "wireguard", ok: false }, { id: "wstunnel", ok: true }],
    { enabled: failover, currentId: "wireguard", failureStreak: 3 });

  return <section className="module">
    <div className="module-title"><div><h2>{t17(lang, "title")}</h2>
      <p>{t17(lang, "note")}</p></div><span className="data-tag">v0.5.6</span></div>
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
      {(Object.keys(RELAY_PORTS) as RelayKind[]).map(k =>
        <button key={k} className="outline" disabled={busy} onClick={() => setKind(k)}
          aria-pressed={kind === k}>{k}{kind === k ? " ✓" : ""}</button>)}
    </div>
    <input value={uri} onChange={e => setUri(e.target.value)} style={{ width: "100%", marginTop: 8 }}
      placeholder={kind === "wstunnel" ? "wss://your-server:443" : kind === "chisel"
        ? "https://user:password@your-server:443" : "quad9-dnscrypt-ip4-filter-pri,cloudflare (or tuic://… to export)"}
      aria-label="Relay server" autoComplete="off" />
    {check && <p><small>{check.ok ? "✓ " : "✗ "}{check.detail}</small></p>}
    {naive && <p><small>{naive.ok ? `✓ Naive → ${naive.host}:${naive.port} — run official naive/sing-box client.` : "✗ " + naive.error}</small></p>}
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
      <button className="outline" disabled={busy} onClick={() => void act("proxyStart")}>{t17(lang, "start")} {kind}</button>
      <button className="outline" disabled={busy} onClick={() => void act("proxyStatus")}>{kind} {t17(lang, "status")}</button>
      <button className="outline" disabled={busy} onClick={() => void act("proxyStop")}>{kind} {t17(lang, "stop")}</button>
      <button className="outline" disabled={busy} onClick={exportTuic}>{t17(lang, "exportTuic")}</button>
      <button className="outline" disabled={busy} onClick={() => void tools()}>{t17(lang, "tools")}</button>
    </div>
    <div className="setting-row"><div><b>{t17(lang, "failover")}</b>
      <small>wireguard → wstunnel → chisel → tor · {fo.switchTo ? `would switch: ${fo.switchTo}` : fo.reason}</small></div>
      <button className={failover ? "switch-control on" : "switch-control"} disabled={busy}
        onClick={() => setFailover(v => !v)} aria-label="Toggle auto-failover" aria-pressed={failover}><i /></button></div>
    <h3>VpnHood (own server) — finished v0.5.6</h3>
    <p><small>{es
      ? "Pega la clave de acceso de TU servidor VpnHood → se guarda en la bóveda DPAPI (nunca se muestra) → conecta con consentimiento. LGPL-2.1."
      : "Paste the access key from YOUR VpnHood SERVER → stored in the DPAPI vault (never shown) → connect with consent. LGPL-2.1 notices in docs. Server install: server/vpnhood/install.sh."}</small></p>
    <input value={vhKey} onChange={e => setVhKey(e.target.value)} style={{ width: "100%" }}
      placeholder="VpnHood access key (from your own server)" aria-label="VpnHood access key"
      autoComplete="off" type="password" />
    <label style={{ display: "block", marginTop: 8 }}>
      <input type="checkbox" checked={vhConsent} onChange={e => setVhConsent(e.target.checked)} />{" "}
      {es ? "Entiendo: aún no hay kill switch probado; verificaré que la IP se mueva."
           : "I understand: no proven kill switch yet; I will verify the IP moves."}
    </label>
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
      <button className="outline" disabled={busy} onClick={() => void vh("vpnhoodProvision")}>Save key to vault</button>
      <button className="outline" disabled={busy} onClick={() => void vh("vpnhoodConnect")}>Connect VpnHood</button>
      <button className="outline" disabled={busy} onClick={() => void vh("vpnhoodStatus")}>VpnHood status</button>
      <button className="outline" disabled={busy} onClick={() => void vh("disconnect")}>Disconnect</button>
    </div>
    {msg && <p><small role="status">{msg}</small></p>}
    <h3>{t17(lang, "catalog")}</h3>
    {EXPAND_CATALOG.map(m => <div className="setting-row" key={m.id}><div>
      <b>{m.name}</b>
      <small>{m.wiring} · {m.kind} · {m.license} — {m.note} </small>
      <a href={m.url} target="_blank" rel="noreferrer">{es ? "Oficial" : "Official"} ↗</a>
    </div></div>)}
  </section>;
}
