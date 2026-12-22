import { useEffect, useRef, useState } from "react";
import { Coins, Gauge, Network, QrCode, ShieldAlert, Shuffle } from "lucide-react";
import type { Lang } from "../lib/enhance2";
import { SAMPLE_LOCATIONS } from "../lib/vpn-core";
import { EARNINGS_NOTE, estimateEarnings, validateChain, chainStats, CHAIN_NOTE,
  validatePortForward, sanitizePortForwards, PORT_FORWARD_NOTE, type PortForward,
  KILL_SWITCH_STEPS, killSwitchVerdict, speedRecommendations, parseWireGuardImport,
  QR_IMPORT_NOTE, BENCHMARK, benchmarkVerdict, TRANSPORTS, DAITA_NOTE, sanitizeDevices, DEVICE_NOTE, t4 } from "../lib/enhance4";

const money = (n: number) => "$" + n.toFixed(2);

export function OwnTunnelPanel({ lang }: { lang: Lang }) {
  const [conf, setConf] = useState(""); const [consent, setConsent] = useState(false);
  const [msg, setMsg] = useState(""); const [busy, setBusy] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const parsed = conf ? parseWireGuardImport(conf) : null;
  const onFile = async (f: File | undefined) => { if (f) setConf(await f.text()); };
  const scanQr = async () => {
    const BD = (window as any).BarcodeDetector;
    if (!BD || !navigator.mediaDevices?.getUserMedia) { setMsg("Camera QR scan not supported here — use file import."); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
      const video = videoRef.current; if (!video) return;
      video.srcObject = stream; await video.play();
      const detector = new BD({ formats: ["qr_code"] });
      const deadline = Date.now() + 30000;
      while (Date.now() < deadline) {
        const codes = await detector.detect(video);
        if (codes?.[0]?.rawValue) { setConf(codes[0].rawValue); setMsg("QR config scanned. Review, then connect."); break; }
        await new Promise(r => setTimeout(r, 400));
      }
      stream.getTracks().forEach(t => t.stop()); video.srcObject = null;
    } catch { setMsg("Camera unavailable or permission denied — use file import."); }
  };
  const connect = async () => {
    const d = window.wickedDesktop as any;
    if (!d?.connectWireGuard) { setMsg("Desktop service bridge unavailable in this build."); return; }
    if (!parsed?.ok) { setMsg(parsed?.error || "Import a valid WireGuard config first."); return; }
    if (!consent) { setMsg("Tick the warning box first — no kill switch yet."); return; }
    setBusy(true);
    try {
      const r = await d.connectWireGuard(conf, (()=>{try{return localStorage.getItem('wicked.killSwitchOptIn')==='1'}catch{return false}})());
      setMsg(r?.success ? "Tunnel connected and handshake verified ✅ Check IP checker — it should show your server IP."
        : "Connect failed: " + (r?.errorCode || "unknown") + ". No tunnel is active. Is WireGuard for Windows installed and your server reachable (UDP port-forward)?");
    } catch { setMsg("Could not reach Wicked Core service. No tunnel is active."); }
    finally { setBusy(false); }
  };
  const disconnect = async () => {
    const d = window.wickedDesktop as any; setBusy(true);
    try { const r = await d?.disconnect(); setMsg(r?.success ? "Disconnected." : "Disconnect failed: " + (r?.errorCode || "unknown")); }
    catch { setMsg("Could not reach service."); } finally { setBusy(false); }
  };
  return <section className="module"><div className="module-title"><div>
    <h2><QrCode size={17}/> {t4(lang, "qrimport")} — own/home tunnel</h2>
    <p>Real tunnel through your own/home WireGuard server — free, no subscription. Needs WireGuard for Windows installed.</p></div>
    <span className="data-tag">REAL TUNNEL</span></div>
    <p><small>{QR_IMPORT_NOTE}</small></p>
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
      <label className="ghost-button">Import .conf file<input type="file" accept=".conf,.txt" hidden
        onChange={e => onFile(e.target.files?.[0])}/></label>
      <button className="ghost-button" onClick={scanQr}>Scan QR with camera</button>
    </div>
    <video ref={videoRef} muted playsInline style={{ width: "100%", maxHeight: 220, borderRadius: 12 }}/>
    <textarea aria-label="WireGuard config" value={conf} onChange={e => setConf(e.target.value)}
      placeholder={"[Interface]\nPrivateKey = …\nAddress = 10.66.66.2/32\nDNS = 1.1.1.1\n\n[Peer]\nPublicKey = …\nAllowedIPs = 0.0.0.0/0, ::/0\nEndpoint = your-home-ip:51820"}
      style={{ width: "100%", minHeight: 130, fontFamily: "monospace" }}/>
    {parsed && <p><small>{parsed.ok
      ? `Valid full-tunnel config → ${parsed.endpoint}${parsed.fullTunnel ? "" : " (WARNING: not full tunnel)"}`
      : "Invalid: " + parsed.error}</small></p>}
    <label style={{ display: "flex", gap: 8 }}><input type="checkbox" checked={consent}
      onChange={e => setConsent(e.target.checked)}/>
      <span>I understand: no kill switch yet — if the tunnel drops, traffic may leak on my real IP until I disconnect.</span></label>
    <div style={{ display: "flex", gap: 8 }}>
      <button className="primary-button" disabled={busy} onClick={connect}>Connect own tunnel</button>
      <button className="ghost-button" disabled={busy} onClick={disconnect}>Disconnect</button>
    </div>
    {msg && <p role="status">{msg}</p>}
  </section>;
}

export function Enhance4Panel({ lang }: { lang: Lang }) {
  const [gb, setGb] = useState(10); const [rate, setRate] = useState(0); const [uptime, setUptime] = useState(90);
  const est = estimateEarnings({ gbPerDay: gb, ratePerGb: rate, uptimePct: uptime });
  const [hops, setHops] = useState<string[]>([]);
  const hopObjs = hops.map(id => SAMPLE_LOCATIONS.find(l => l.id === id)!).filter(Boolean)
    .map(l => ({ id: l.id, city: l.city, latencyMs: l.latencyMs, sample: l.sample }));
  const chainErr = hops.length ? validateChain(hopObjs) : null;
  const [forwards, setForwards] = useState<PortForward[]>(() => {
    try { return sanitizePortForwards(JSON.parse(localStorage.getItem("wicked.portForwards") || "[]")); } catch { return []; }
  });
  useEffect(() => { try { localStorage.setItem("wicked.portForwards", JSON.stringify(forwards)); } catch {} }, [forwards]);
  const [pf, setPf] = useState({ label: "", protocol: "udp" as PortForward["protocol"], externalPort: 51820, internalPort: 51820 });
  const [pfMsg, setPfMsg] = useState("");
  const [checked, setChecked] = useState<boolean[]>(KILL_SWITCH_STEPS.map(() => false));
  const [transport, setTransport] = useState(() => localStorage.getItem("wicked.transport") || "udp");
  const [daita, setDaita] = useState(false); // OFF by default
  const [devices, setDevices] = useState<string[]>(() => { try { return sanitizeDevices(JSON.parse(localStorage.getItem("wicked.devices") || "[]")); } catch { return []; } });
  const [deviceName, setDeviceName] = useState("");
  const [bench, setBench] = useState<Record<string, boolean>>(() => { try { return JSON.parse(localStorage.getItem('wicked.benchmark') || '{}'); } catch { return {}; } });
  const [lat, setLat] = useState(40); const [mtu, setMtu] = useState(1420); const [dnsMs, setDnsMs] = useState(20);
  const recs = speedRecommendations({ latencyMs: lat, protocol: "wireguard", mtu, dnsMs, hops: Math.max(1, hops.length) });
  return <>
    <OwnTunnelPanel lang={lang}/>
    <section className="module"><div className="module-title"><div>
      <h2><Coins size={17}/> {t4(lang, "earnings")}</h2><p>{EARNINGS_NOTE}</p></div>
      <span className="data-tag">ESTIMATE</span></div>
      <label>GB/day shared <input type="number" min={0} value={gb} onChange={e => setGb(Number(e.target.value))}/></label>
      <label>Rate $/GB (you set it — none exists yet) <input type="number" min={0} step="0.01" value={rate} onChange={e => setRate(Number(e.target.value))}/></label>
      <label>Uptime % <input type="number" min={0} max={100} value={uptime} onChange={e => setUptime(Number(e.target.value))}/></label>
      {est ? <p>Estimated: <b>{money(est.daily)}/day · {money(est.monthly)}/month · {money(est.yearly)}/year</b> — at $0 rate this is $0, honestly.</p>
        : <p>Enter valid numbers.</p>}
    </section>
    <section className="module"><div className="module-title"><div>
      <h2><Shuffle size={17}/> {t4(lang, "chain")}</h2><p>{CHAIN_NOTE}</p></div>
      <span className="data-tag">PLAN</span></div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        {SAMPLE_LOCATIONS.filter(l => l.kind === "datacenter").map(l =>
          <button key={l.id} className={hops.includes(l.id) ? "primary-button" : "ghost-button"}
            aria-pressed={hops.includes(l.id)}
            onClick={() => setHops(h => h.includes(l.id) ? h.filter(x => x !== l.id) : [...h, l.id].slice(-3))}>
            {hops.includes(l.id) ? (hops.indexOf(l.id) + 1) + ". " : ""}{l.city}</button>)}
      </div>
      {hops.length > 0 && (chainErr ? <p>{chainErr}</p>
        : <p>{hopObjs.map(h => h.city).join(" → ")} · ~{chainStats(hopObjs).totalLatencyMs}ms sample latency · {chainStats(hopObjs).speedNote}</p>)}
    </section>
    <section className="module"><div className="module-title"><div>
      <h2><Network size={17}/> {t4(lang, "ports")}</h2><p>{PORT_FORWARD_NOTE}</p></div>
      <span className="data-tag">LOCAL</span></div>
      <input aria-label="Name" placeholder="Name (e.g. game server)" value={pf.label} onChange={e => setPf({ ...pf, label: e.target.value })}/>
      <select aria-label="Protocol" value={pf.protocol} onChange={e => setPf({ ...pf, protocol: e.target.value as PortForward["protocol"] })}>
        <option value="udp">UDP</option><option value="tcp">TCP</option><option value="both">Both</option></select>
      <label>External <input type="number" value={pf.externalPort} onChange={e => setPf({ ...pf, externalPort: Number(e.target.value) })}/></label>
      <label>Internal <input type="number" value={pf.internalPort} onChange={e => setPf({ ...pf, internalPort: Number(e.target.value) })}/></label>
      <button className="primary-button" onClick={() => {
        const item: PortForward = { id: String(Date.now()), ...pf, enabled: true };
        const err = validatePortForward(item, forwards);
        if (err) { setPfMsg(err); return; }
        setForwards(f => [...f, item]); setPfMsg("Saved locally.");
      }}>Add forward</button>
      {pfMsg && <p role="status">{pfMsg}</p>}
      {forwards.map(f => <div key={f.id} className="setting-row"><div>
        <b>{f.label}</b><small>{f.protocol.toUpperCase()} {f.externalPort} → {f.internalPort}</small></div>
        <button className={f.enabled ? "switch-control on" : "switch-control"} aria-pressed={f.enabled}
          aria-label={"Toggle " + f.label}
          onClick={() => setForwards(all => all.map(x => x.id === f.id ? { ...x, enabled: !x.enabled } : x))}><i/></button>
        <button className="ghost-button" onClick={() => setForwards(all => all.filter(x => x.id !== f.id))}>Remove</button>
      </div>)}
    </section>
    <section className="module"><div className="module-title"><div>
      <h2><ShieldAlert size={17}/> {t4(lang, "killtest")}</h2>
      <p>{killSwitchVerdict(checked, false)}</p></div><span className="data-tag">GATED</span></div>
      {KILL_SWITCH_STEPS.map((s, i) => <label key={s} style={{ display: "flex", gap: 8 }}>
        <input type="checkbox" checked={checked[i]}
          onChange={e => setChecked(c => c.map((v, j) => j === i ? e.target.checked : v))}/><span>{s}</span></label>)}
    </section>
    <section className="module"><div className="module-title"><div>
      <h2><Gauge size={17}/> {t4(lang, "speed")}</h2><p>Recommendations from your numbers — nearby WireGuard wins.</p></div>
      <span className="data-tag">TIPS</span></div>
      <label>Latency ms <input type="number" value={lat} onChange={e => setLat(Number(e.target.value))}/></label>
      <label>MTU <input type="number" value={mtu} onChange={e => setMtu(Number(e.target.value))}/></label>
      <label>DNS ms <input type="number" value={dnsMs} onChange={e => setDnsMs(Number(e.target.value))}/></label>
      <ul>{recs.map(r => <li key={r}>{r}</li>)}</ul>
    </section>
    <section className="module"><div className="module-title"><div>
      <h2><Gauge size={17}/> Benchmark vs your $5/mo VPN</h2>
      <p>{benchmarkVerdict(bench)}</p></div><span className="data-tag">REPLACEMENT BAR</span></div>
      {BENCHMARK.map(b => <label key={b.id} style={{ display: "flex", gap: 8 }}>
        <input type="checkbox" checked={Boolean(bench[b.id])} onChange={e => {
          const next = { ...bench, [b.id]: e.target.checked }; setBench(next);
          try { localStorage.setItem("wicked.benchmark", JSON.stringify(next)); } catch {}
        }}/><span><b>{b.label}</b> — target: {b.target}<br/><small>How: {b.how}</small></span></label>)}
    </section>
    <section className="module"><div className="module-title"><div>
      <h2><Network size={17}/> Obfuscation + devices (Mullvad-style)</h2>
      <p>Transport choice is saved; non-UDP needs server support that does not exist yet.</p></div>
      <span className="data-tag">PREFERENCE</span></div>
      {TRANSPORTS.map(tr => <label key={tr.id} style={{ display: "flex", gap: 8 }}>
        <input type="radio" name="transport" checked={transport === tr.id}
          onChange={() => { setTransport(tr.id); try { localStorage.setItem("wicked.transport", tr.id); } catch {} }}/>
        <span><b>{tr.label}</b><br/><small>{tr.note}</small></span></label>)}
      <div className="setting-row"><div><b>DAITA traffic-pattern defense</b><small>{DAITA_NOTE}</small></div>
        <button className={daita ? "switch-control on" : "switch-control"} aria-pressed={daita}
          aria-label="Toggle DAITA preference" onClick={() => setDaita(v => !v)}><i/></button></div>
      <p><small>{DEVICE_NOTE}</small></p>
      <input aria-label="Device name" placeholder="Device name (max 5)" value={deviceName}
        onChange={e => setDeviceName(e.target.value)}/>
      <button className="ghost-button" onClick={() => {
        const next = sanitizeDevices([...devices, deviceName]); setDevices(next); setDeviceName("");
        try { localStorage.setItem("wicked.devices", JSON.stringify(next)); } catch {}
      }}>Add device</button>
      {devices.map(d => <div key={d} className="setting-row"><div><b>{d}</b></div>
        <button className="ghost-button" onClick={() => {
          const next = devices.filter(x => x !== d); setDevices(next);
          try { localStorage.setItem("wicked.devices", JSON.stringify(next)); } catch {}
        }}>Remove</button></div>)}
    </section>
  </>;
}
