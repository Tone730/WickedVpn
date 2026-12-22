import { useState } from "react";
import { OWN_ROUTES, ORACLE_REGIONS, PROVISION_SCRIPTS, OWN_LOCATION_NOTE } from "../lib/ownlocations";
import type { Lang } from "../lib/enhance2";

// v0.5.3: build our own locations (Oracle/Google/home/AWS/paid) + gaming
// performance measured-only. Nothing here is a live Wicked location yet.
export function OwnLocationsPanel({ lang }: { lang: Lang }) {
  const es = lang === "es";
  const [region, setRegion] = useState<string>(ORACLE_REGIONS[0]);
  const [msg, setMsg] = useState("");
  const copy = async (cmd: string) => {
    try { await navigator.clipboard.writeText(cmd); setMsg(`Copied: ${cmd}`); }
    catch { setMsg(`Copy manually: ${cmd}`); }
  };
  return <section className="module"><div className="module-title"><div>
    <h2>{es ? "Crear nuestras propias ubicaciones" : "Build our own locations"}</h2>
    <p>{OWN_LOCATION_NOTE}</p></div><span className="data-tag">NOT LIVE YET</span></div>
    {OWN_ROUTES.map(r => <div className="setting-row" key={r.id}><div>
      <b>{r.name}</b>
      <small>{es ? "Gratis" : "Free"}: {r.free}</small>
      <small>⚠️ {r.warnings}</small>
      <small>{r.steps.map((s, i) => `${i + 1}. ${s}`).join("  ")}</small>
      <a href={r.url} target="_blank" rel="noreferrer">{es ? "Página oficial" : "Official page"} ↗</a>
    </div></div>)}
    <div className="setting-row"><div>
      <b>Oracle region picker</b>
      <small>{region} — your server once provisioned, not live yet. Always Free is home-region only; capacity varies, check the console.</small></div>
      <select value={region} aria-label="Oracle region" onChange={e => setRegion(e.target.value)}>
        {ORACLE_REGIONS.map(r => <option key={r} value={r}>{r}</option>)}
      </select></div>
    <h3>{es ? "Scripts de aprovisionamiento (ya en el repo)" : "Provisioning scripts (already in the repo)"}</h3>
    {PROVISION_SCRIPTS.map(s => <div className="setting-row" key={s.id}><div>
      <b>{s.label}</b><small><code>{s.cmd}</code></small></div>
      <button className="outline" style={{ width: "auto", marginTop: 0 }}
        onClick={() => void copy(s.cmd)}>{es ? "Copiar" : "Copy"}</button></div>)}
    <div className="setting-row"><div><b>Detect mesh exit nodes</b>
      <small>Tailscale / NetBird / ZeroTier status commands — run on your PC to prove the exit node is really yours and up.</small></div>
      <span>
        {["tailscale status", "netbird status", "zerotier-cli info"].map(c =>
          <button key={c} className="outline" style={{ width: "auto", marginTop: 0 }}
            onClick={() => void copy(c)}>{c}</button>)}
      </span></div>
    {msg && <div className="module-foot" role="status">{msg}</div>}
    <h3>ONE real server — end-to-end checklist</h3>
    {["1. Provision: Oracle Always Free / home / VPS + provision script (or VpnHood SERVER on one Linux VPS)",
      "2. Open UDP (WireGuard 51820) or VpnHood port in cloud firewall/router",
      "3. Generate config/access key on YOUR server (never sample/shared keys)",
      "4. Add server in Admin directory (host, port, public key) or import config in Connect",
      "5. Connect from Wicked — Connected only after real handshake",
      "6. IP pin moves on the map + DNS inside tunnel (leak checks)",
      "7. Kill-switch proof PASS + Mullvad benchmark before cancelling $5/mo",
      "8. Only then: payments/lawyer/signing/audit before selling"].map(step =>
      <div className="setting-row" key={step}><div><small>{step}</small></div></div>)}
  </section>;
}

export function GamingPanel({ lang }: { lang: Lang }) {
  const es = lang === "es";
  const [host, setHost] = useState("1.1.1.1");
  const [busy, setBusy] = useState(false);
  const [out, setOut] = useState("");
  const measure = async () => {
    setBusy(true); setOut("");
    const probe = (window as any).wickedDesktop?.probe;
    if (!probe) { setOut(es ? "Necesita la app de escritorio (EXE) para medir de verdad." : "Needs the desktop app (EXE) to measure for real — nothing faked in browser."); setBusy(false); return; }
    const samples: number[] = [];
    for (let i = 0; i < 5; i++) {
      try { const r = await probe(host.trim(), 443); if (r?.ok && typeof r.ms === "number") samples.push(r.ms); } catch { /* count misses honestly */ }
    }
    if (!samples.length) { setOut(`No replies from ${host}:443 — latency unknown, not faked. Try another host or check connection.`); setBusy(false); return; }
    const avg = samples.reduce((a, b) => a + b, 0) / samples.length;
    const jitter = Math.max(...samples) - Math.min(...samples);
    setOut(`${host}:443 — ${samples.length}/5 replies · avg ${avg.toFixed(0)} ms · min ${Math.min(...samples).toFixed(0)} ms · jitter (max-min) ${jitter.toFixed(0)} ms. ` +
      (avg < 40 ? "Great for gaming." : avg < 80 ? "Playable for most games." : avg < 150 ? "Noticeable delay; pick a nearer server." : "Too slow for competitive gaming; pick a nearer server / wired connection."));
    setBusy(false);
  };
  return <section className="module"><div className="module-title"><div>
    <h2>{es ? "Rendimiento gaming (medido, no inventado)" : "Gaming performance (measured, not invented)"}</h2>
    <p>Latency/jitter only from real probes. No fake FPS or ping claims. WireGuard is preferred for gaming (lowest overhead); nearest owned/provider location wins; wired beats Wi-Fi; Tor/WARP-exit and far free servers will feel slow.</p></div>
    <span className="data-tag">MEASURED ONLY</span></div>
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
      <input value={host} aria-label="Gaming probe host" onChange={e => setHost(e.target.value)} placeholder="game server host or 1.1.1.1" />
      <button className="primary-action" style={{ width: "auto" }} disabled={busy} onClick={() => void measure()}>
        {busy ? "Measuring…" : es ? "Medir latencia/jitter" : "Measure latency/jitter"}</button>
    </div>
    {out && <div className="module-foot" role="status">{out}</div>}
    <div className="setting-row"><div><small>Tip: measure before connecting, then again through the tunnel — the difference is the tunnel's real cost. Connection-manager auto-selection/failover stays OFF unless you turn it on.</small></div></div>
  </section>;
}
