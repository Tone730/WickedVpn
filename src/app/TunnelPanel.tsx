import { useEffect, useRef, useState } from "react";
import { Cable } from "lucide-react";
import { generateWgKeyPair } from "../lib/home-server";
import { connectRequestBody, finalizeAssignedConfig, handshakeWatchdog, TUNNEL_NOTE, t7 } from "../lib/tunnel";
import type { Lang } from "../lib/enhance2";

function deviceId(): string {
  let id = localStorage.getItem("wicked.deviceId") || "";
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(id)) {
    id = "dev-" + Array.from(crypto.getRandomValues(new Uint8Array(9))).map(b => b.toString(16).padStart(2, "0")).join("");
    localStorage.setItem("wicked.deviceId", id);
  }
  return id;
}

export function TunnelPanel({ lang }: { lang: Lang }) {
  const [backend, setBackend] = useState(() => localStorage.getItem("wicked.backendUrl") || "");
  const [account, setAccount] = useState("");
  const [pfOn, setPfOn] = useState(false); // OFF by default
  const [pfPort, setPfPort] = useState("51820");
  const [pfProto, setPfProto] = useState("udp");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [watch, setWatch] = useState("");
  const connectedSince = useRef<number | null>(null);

  useEffect(() => { localStorage.setItem("wicked.backendUrl", backend); }, [backend]);
  // Handshake watchdog: poll real service status, surface dead tunnels honestly.
  useEffect(() => {
    const t = window.setInterval(async () => {
      try {
        const r: any = await window.wickedDesktop?.status();
        const phase = r?.status?.phase ?? "unknown";
        if (phase === "connected" && !connectedSince.current) connectedSince.current = Date.now();
        if (phase !== "connected") connectedSince.current = null;
        const hs = r?.status?.lastHandshakeAt ? Date.parse(r.status.lastHandshakeAt) : null;
        const w = handshakeWatchdog({ phase, lastHandshakeAt: hs, connectedSince: connectedSince.current, reconnectEnabled: false, attempts: 0 });
        setWatch(phase === "connected" ? `Watchdog: ${w.action} — ${w.reason}` : "");
      } catch { setWatch(""); }
    }, 5000);
    return () => window.clearInterval(t);
  }, []);

  const oneClick = async () => {
    setBusy(true); setMsg("");
    try {
      const base = backend.replace(/\/$/, "");
      if (!/^https?:\/\//.test(base)) throw new Error("Set the backend URL first (John deploys it; no fake server).");
      if (!window.wickedDesktop?.connectWireGuard) throw new Error("Desktop service bridge unavailable — install the EXE.");
      const keys = await generateWgKeyPair(); // private key stays on this PC
      const res = await fetch(base + "/account/connect", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify(connectRequestBody({
          accountNumber: account, deviceId: deviceId(), clientPublicKey: keys.publicKey,
          portForward: pfOn ? { protocol: pfProto, internalPort: Number(pfPort) } : null,
        })),
      });
      const data = await res.json().catch(() => ({}));
      if (!data.ok) throw new Error(data.error || `Backend refused (${res.status}). No tunnel started.`);
      const fin = finalizeAssignedConfig(data.config, keys.privateKey);
      if (!fin.ok) throw new Error(fin.error);
      const r = await window.wickedDesktop.connectWireGuard(fin.config, (()=>{try{return localStorage.getItem('wicked.killSwitchOptIn')==='1'}catch{return false}})());
      if (r && r.success === false) throw new Error("Service refused: " + (r.errorCode || "unknown") + ". Server peer sync may need ~1 min — then retry.");
      const pf = data.portForward?.ok ? ` Port forward: ${data.server.endpoint.split(":")[0]}:${data.portForward.forward.externalPort} → you:${data.portForward.forward.internalPort} (${data.portForward.forward.protocol}, applies on server sync).`
        : data.portForward ? ` Port forward refused: ${data.portForward.error}` : "";
      setMsg(`Connected path ready: ${data.server.city}, ${data.server.country} · tunnel IP ${data.tunnelIp} · MTU ${data.mtu} · DNS inside tunnel.${pf}`);
    } catch (e: any) { setMsg(e?.message || "Connect failed. No tunnel is active."); }
    finally { setBusy(false); }
  };

  return <section className="module">
    <div className="module-title"><div><h2><Cable size={17}/> {t7(lang, "title")}</h2><p>{TUNNEL_NOTE}</p></div>
    <span className="data-tag">REAL TUNNEL</span></div>
    <div className="form-grid">
      <label>{t7(lang, "backend")}<input value={backend} onChange={e => setBackend(e.target.value)} placeholder="https://your-backend.example"/></label>
      <label>{t7(lang, "account")}<input value={account} onChange={e => setAccount(e.target.value)} placeholder="1234 5678 9012 3456" autoComplete="off"/></label>
    </div>
    <div className="setting-row"><div><b>{t7(lang, "pf")}</b><small>OFF by default. Allocates a real external port on the server (NAT rule applied on sync).</small></div>
      <button className={pfOn ? "switch-control on" : "switch-control"} aria-pressed={pfOn} aria-label="Toggle port forward request" onClick={() => setPfOn(v => !v)}><i/></button></div>
    {pfOn && <div className="form-grid">
      <label>Protocol<select value={pfProto} onChange={e => setPfProto(e.target.value)}><option>udp</option><option>tcp</option><option>both</option></select></label>
      <label>Your local port<input value={pfPort} onChange={e => setPfPort(e.target.value)} inputMode="numeric"/></label>
    </div>}
    <button className="primary-action" disabled={busy} onClick={oneClick}>{busy ? "Working…" : t7(lang, "connect")}</button>
    {msg && <div className="module-foot">{msg}</div>}
    {watch && <div className="module-foot">{watch}</div>}
  </section>;
}
