import { useState } from "react";
import { AlertTriangle, Download, Globe2, Home, KeyRound } from "lucide-react";
import { buildHomeServerConfigs, generateWgKeyPair, validateHomeServer } from "../lib/home-server";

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
  const [confs, setConfs] = useState<{ serverConf: string; clientConf: string } | null>(null);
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
      const [server, client] = await Promise.all([generateWgKeyPair(), generateWgKeyPair()]);
      setConfs(buildHomeServerConfigs(input, server, client));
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
        <label>DNS<input value={dns} onChange={e => setDns(e.target.value)} /></label>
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
          <button className="outline" onClick={() => download("wicked-home-client.conf", confs.clientConf)}><Download size={14} /> Client config (phone/laptop)</button>
        </div>
        <ol style={{ marginTop: 12, lineHeight: 1.7, fontSize: 13 }}>
          <li>Router: forward <b>UDP {port}</b> to this PC.</li>
          <li>This PC: install WireGuard for Windows, Add Tunnel → Add empty tunnel, paste the server config, Activate.</li>
          <li>Phone/laptop: import the client config in the WireGuard app and connect.</li>
          <li>Keep the configs private — they contain private keys. Generating again makes new keys and breaks old clients.</li>
        </ol>
      </>}
    </section>
  );
}
