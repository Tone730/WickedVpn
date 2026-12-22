import { useState } from "react";
import { AlertTriangle, Download, Globe2, Home, KeyRound } from "lucide-react";
import { generateWgKeyPair, validateHomeServer } from "../lib/home-server";
import { buildMultiPeerConfigs, DNS_PRESETS } from "../lib/enhance";
import QRCode from "qrcode";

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
      const peers = await Promise.all(names.map(async name => ({ name, keys: await generateWgKeyPair() })));
      setConfs(buildMultiPeerConfigs(input, server, peers)); setQr(null);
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
      {myIp && <div className="module-foot"><Globe2 size={14} /> Your public IP: <b>{myIp}</b> — if your router's WAN IP is different, you are behind CGNAT and home hosting will not work.</div>}
      {error && <div className="module-foot"><AlertTriangle size={14} /> {error}</div>}
      {confs && <>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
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
      </>}
    </section>
  );
}
