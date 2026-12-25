import { useState } from "react";
import { AlertTriangle, Download, Globe2, Home, KeyRound } from "lucide-react";
import { generateWgKeyPair, validateHomeServer } from "../lib/home-server";
import { DNS_PRESETS } from "../lib/enhance";
import { makeManagedPeers, revokePeer, rotatePeer, setPeerCap, buildManagedConfigs, evaluateHealth, healthScore, type ManagedPeer } from "../lib/enhance2";
import type { WgKeyPair } from "../lib/home-server";
import QRCode from "qrcode";
import { MaskedIp } from "./MaskedIp";
import { buildZip, peerPackFiles } from "../lib/enhance3";

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
  const a = document.createElement("a");
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function HomeServerPanel() {
  const [host, setHost] = useState("");
  const [port, setPort] = useState("51820");
  const [dns, setDns] = useState("1.1.1.1");
  const [error, setError] = useState("");
  const [confs, setConfs] = useState<{ serverConf: string; clientConfs: { name: string; ip: string; conf: string }[] } | null>(null);
  // Session-only: keys stay in memory, never persisted. Reload = regenerate.
  const [serverKeys, setServerKeys] = useState<WgKeyPair | null>(null);
  const [peers, setPeers] = useState<ManagedPeer[]>([]);
  const [serviceMsg, setServiceMsg] = useState("");
  const rebuild = (next: ManagedPeer[], srv = serverKeys) => {
    setPeers(next);
    if (!srv) return;
    try { setConfs(buildManagedConfigs({ endpointHost: host, port: Number(port), dns }, srv, next)); setError(""); }
    catch (e) { setConfs(null); setError(e instanceof Error ? e.message : "No active peers."); }
  };
  const homeService = async (start: boolean) => {
    const d = window.wickedDesktop;
    if (!d?.homeStart || !d?.homeStop) { setServiceMsg("Desktop service bridge unavailable — use the manual WireGuard steps below."); return; }
    if (start && !confs) { setServiceMsg("Generate configs first."); return; }
    try {
      const r = start ? await d.homeStart(confs!.serverConf) : await d.homeStop();
      setServiceMsg(r.success ? (start ? "Home server started by Wicked Core." : "Home server stopped.")
        : `Service refused (${r.errorCode || "unknown"}): one-click start stays blocked until the kill switch is proven. Use the manual WireGuard steps below — no server was started.`);
    } catch { setServiceMsg("Could not reach Wicked Core. No server was started."); }
  };
  const [peerNames, setPeerNames] = useState("Phone");
  const [qr, setQr] = useState<{ name: string; url: string } | null>(null);
  const [myIp, setMyIp] = useState("");
  const [ipBusy, setIpBusy] = useState(false);

  const checkIp = async () => {
    setIpBusy(true); setMyIp("");
    try {
      const r = await fetch("https://api.ipify.org?format=json");
      const j = await r.json();
      setMyIp(typeof j.ip === "string" ? j.ip : "Could not read IP.");
      if (typeof j.ip === "string" && !host) setHost(j.ip);
    } catch { setMyIp("IP check failed (offline?)."); }
    setIpBusy(false);
  };

  const generate = async () => {
    const input = { endpointHost: host, port: Number(port), dns };
    const problem = validateHomeServer(input);
    if (problem) { setError(problem); setConfs(null); return; }
    try {
      const names = peerNames.split(",").map(x => x.trim()).filter(Boolean).slice(0, 50);
      if (!names.length) { setError("Add at least one device name (comma-separated for multiple)."); return; }
      const server = await generateWgKeyPair();
      const generated = await Promise.all(names.map(async name => ({ name, keys: await generateWgKeyPair() })));
      const managed = makeManagedPeers(generated);
      setServerKeys(server); setPeers(managed);
      setConfs(buildManagedConfigs(input, server, managed)); setQr(null); setServiceMsg("");
      setError("");
    } catch {
      setError("Key generation is not supported in this build. Use `wg genkey` instead.");
      setConfs(null);
    }
  };

  return (
    <section className="module">
      <div className="module-title">
        <div>
          <h2><Home size={17} /> Home server (free, no card)</h2>
          <p>Turn this PC into your own WireGuard server. Real residential IP, $0.
             Keys are made on this device and never uploaded. Personal use only —
             speed is capped by your home upload, and CGNAT connections cannot host.</p>
        </div>
        <span className="data-tag">HOME SERVER</span>
      </div>
      <div className="form-grid">
        <label>HOME PUBLIC IP / DDNS<input value={host} onChange={e => setHost(e.target.value)} placeholder="home.example.com" /></label>
        <label>UDP PORT<input value={port} onChange={e => setPort(e.target.value)} inputMode="numeric" /></label>
        <label>DNS PRESET<select value={dns} onChange={e => setDns(e.target.value)} aria-label="DNS preset">
          {DNS_PRESETS.map(p => <option key={p.dns} value={p.dns}>{p.name}</option>)}
          {!DNS_PRESETS.some(p => p.dns === dns) && <option value={dns}>Custom {dns}</option>}</select></label>
        <label>DEVICES (comma-separated, one config + QR each)<input value={peerNames} onChange={e => setPeerNames(e.target.value)} placeholder="Phone, Laptop, Tablet" /></label>
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
        <button className="outline" onClick={checkIp} disabled={ipBusy}><Globe2 size={14} /> {ipBusy ? "Checking…" : "What is my public IP?"}</button>
        <button className="primary-action" onClick={generate}><KeyRound size={15} /> Generate server + client configs</button>
      </div>
      {myIp && <div className="module-foot"><Globe2 size={14} /> Your public IP: {/^[0-9a-fA-F:.]+$/.test(myIp) ? <MaskedIp ip={myIp}/> : <b>{myIp}</b>} — if your router's WAN IP is different, you are behind CGNAT and home hosting will not work.</div>}
      {error && <div className="module-foot"><AlertTriangle size={14} /> {error}</div>}
      {confs && <>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
          <button className="outline" style={{width:"auto"}} onClick={() => { const zip = buildZip(peerPackFiles(confs.serverConf, confs.clientConfs));
            const url = URL.createObjectURL(new Blob([zip.buffer as ArrayBuffer], { type: "application/zip" }));
            const a = document.createElement("a"); a.href = url; a.download = "wicked-peer-pack.zip"; a.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000); }}><Download size={14}/> Peer pack (.zip, contains private keys)</button>
          <button className="outline" onClick={() => download("wicked-home-server.conf", confs.serverConf)}><Download size={14} /> Server config (this PC)</button>
          {confs.clientConfs.map(c => <span key={c.ip} style={{display:"inline-flex",gap:6}}>
            <button className="outline" style={{width:"auto"}} onClick={() => download(`wicked-home-${c.name.replace(/\s+/g,"-").toLowerCase()}.conf`, c.conf)}><Download size={14} /> {c.name} config</button>
            <button className="outline" style={{width:"auto"}} aria-label={`Show QR code for ${c.name}`}
              onClick={async () => setQr({ name: c.name, url: await QRCode.toDataURL(c.conf, { width: 280, margin: 2 }) })}>QR {c.name}</button>
          </span>)}
        </div>
        {qr && <div style={{marginTop:12}}><b style={{fontSize:12}}>Scan with WireGuard app — {qr.name}</b><br/>
          <img src={qr.url} alt={`WireGuard QR code for ${qr.name}`} width={280} height={280} style={{background:"#fff",padding:8,borderRadius:8}}/>
          <div className="module-foot"><AlertTriangle size={14}/> This QR contains a private key — scan it yourself, never share a photo of it.</div></div>}
        <ol style={{ marginTop: 12, lineHeight: 1.7, fontSize: 13 }}>
          <li>Router: forward <b>UDP {port}</b> to this PC.</li>
          <li>This PC: install WireGuard for Windows, Add Tunnel → Add empty tunnel, paste the server config, Activate.</li>
          <li>Each device: scan its QR in the WireGuard app (or import its config) and connect.</li>
          <li>Keep the configs private — they contain private keys. Generating again makes new keys and breaks old clients.</li>
        </ol>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
          <button className="primary-action" onClick={() => homeService(true)}>Start home server (one click)</button>
          <button className="outline" style={{ width: "auto", marginTop: 0 }} onClick={() => homeService(false)}>Stop home server</button>
        </div>
        {serviceMsg && <div className="module-foot"><AlertTriangle size={14} /> {serviceMsg}</div>}
        <h3 style={{ marginTop: 16, fontSize: 13 }}>Peers (this session only — keys are never saved)</h3>
        {peers.map(peer => (
          <div className="setting-row" key={peer.name}>
            <div><b>{peer.name}</b> <small>{peer.ip}{peer.revoked ? " · REVOKED" : ""}</small>
              <small>Cap is recorded in the server config; WireGuard cannot enforce it (router QoS / service needed).</small></div>
            <label style={{ fontSize: 11 }}>CAP Mbps (0 = unlimited)
              <input type="number" min={0} max={10000} value={peer.capMbps} style={{ width: 90, marginLeft: 6 }}
                aria-label={`Bandwidth cap for ${peer.name}`}
                onChange={e => { const v = Number(e.target.value); if (Number.isInteger(v) && v >= 0 && v <= 10000) rebuild(setPeerCap(peers, peer.name, v)); }} /></label>
            <button className="outline" style={{ width: "auto", marginTop: 0 }}
              onClick={async () => rebuild(rotatePeer(peers, peer.name, await generateWgKeyPair()))}>Rotate keys</button>
            {!peer.revoked && <button className="outline" style={{ width: "auto", marginTop: 0 }}
              onClick={() => rebuild(revokePeer(peers, peer.name))}>Revoke</button>}
          </div>
        ))}
        <small>After revoke/rotate/cap changes, re-download the server config and re-apply it in WireGuard; rotated devices need their new QR/config.</small>
      </>}
      {(() => { const checks = evaluateHealth({ serviceUp: Boolean(window.wickedDesktop), publicIpKnown: Boolean(myIp || host),
        cgnatSuspected: /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(myIp), portValid: Number.isInteger(Number(port)) && Number(port) >= 1 && Number(port) <= 65535,
        activePeers: peers.filter(x => !x.revoked).length, configsGenerated: Boolean(confs) });
        return <div style={{ marginTop: 14 }}><b style={{ fontSize: 12 }}>Server health — {healthScore(checks)}%</b>
          {checks.map(c => <div className="setting-row" key={c.label}><div><b>{c.ok ? "✓" : "✗"} {c.label}</b><small>{c.detail}</small></div></div>)}</div>; })()}
    </section>
  );
}
