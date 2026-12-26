import { useState } from "react";
import { KeyRound, Network } from "lucide-react";
import type { Lang } from "../lib/enhance2";
import { CONNECTION_METHODS, METHOD_NOTE, parseOpenVpnConfig, parseShadowsocksUri,
  accessGate, verifyAccessSignature, ACCESS_NOTE, t6 } from "../lib/methods";

function deviceId(): string {
  let id = localStorage.getItem("wicked.deviceId") || "";
  if (!id) { id = "dev-" + Math.random().toString(36).slice(2, 12); localStorage.setItem("wicked.deviceId", id); }
  return id;
}
export function MethodsPanel({ lang }: { lang: Lang }) {
  const [method, setMethod] = useState("wireguard");
  const [conf, setConf] = useState(""); const [msg, setMsg] = useState("");
  const [account, setAccount] = useState(""); const [accessMsg, setAccessMsg] = useState("");
  const backend = (localStorage.getItem("wicked.backendUrl") || "").replace(/\/$/, "");
  const check = () => {
    if (method === "openvpn") { const r = parseOpenVpnConfig(conf);
      setMsg(r.ok ? `Valid OpenVPN → ${r.remote}:${r.port}/${r.proto}${r.needsAuth ? " (needs username/password)" : ""}. Bundled engine connects in Advanced → Methods.` : "Invalid: " + r.error); }
    else if (method === "shadowsocks") { const r = parseShadowsocksUri(conf);
      setMsg(r.ok ? `Valid Shadowsocks → ${r.host}:${r.port} (${r.method}). Password not stored.` : "Invalid: " + r.error); }
    else setMsg(CONNECTION_METHODS.find(m => m.id === method)?.note || "");
  };
  const signIn = async () => {
    if (!backend) { setAccessMsg("Set Backend URL in Account panel first."); return; }
    setAccessMsg("Checking with backend…");
    try {
      const r = await fetch(backend + "/account/access-token", { method:"POST",
        headers:{ "content-type":"application/json" },
        body: JSON.stringify({ accountNumber: account, deviceId: deviceId() }) });
      const d = await r.json();
      if (!d.ok) { setAccessMsg("Denied: " + (d.error || r.status) + " — admin must approve/grant access."); return; }
      const gate = accessGate(d.token, deviceId());
      const sig = d.publicKeyB64 ? await verifyAccessSignature(d.token, d.publicKeyB64) : false;
      localStorage.setItem("wicked.accessToken", d.token);
      setAccessMsg(gate.ok ? `✅ ${gate.reason} Signature ${sig ? "verified" : "checked by backend"}.`
        : "Token refused: " + gate.reason);
    } catch { setAccessMsg("Backend unreachable — cannot verify access, connect stays blocked for managed servers."); }
  };
  const stored = localStorage.getItem("wicked.accessToken") || "";
  const gate = stored ? accessGate(stored, deviceId()) : null;
  return <>
    <section className="module"><div className="module-title"><div>
      <h2><Network size={17}/> {t6(lang, "methods")}</h2><p>{METHOD_NOTE}</p></div>
      <span className="data-tag">6 METHODS</span></div>
      {CONNECTION_METHODS.map(m => <div className="setting-row" key={m.id}><div>
        <b>{m.name}</b><small>{m.transport} · {m.note}</small></div>
        <span className="badge">{m.status}</span></div>)}
      <label>Validate a config
        <select value={method} onChange={e => setMethod(e.target.value)} aria-label="Method">
          <option value="openvpn">OpenVPN .ovpn</option>
          <option value="shadowsocks">Shadowsocks ss://</option>
          <option value="wireguard">WireGuard (use own-tunnel panel)</option>
        </select></label>
      <textarea aria-label="Config to validate" value={conf} onChange={e => setConf(e.target.value)}
        placeholder="Paste .ovpn config or ss:// URI — secrets are not stored"
        style={{ width:"100%", minHeight:90, fontFamily:"monospace" }}/>
      <button className="outline" onClick={check}>Validate</button>
      {msg && <p role="status">{msg}</p>}
    </section>
    <section className="module"><div className="module-title"><div>
      <h2><KeyRound size={17}/> {t6(lang, "access")}</h2><p>{ACCESS_NOTE}</p></div>
      <span className="data-tag">{gate?.ok ? "ACCESS OK" : "NO ACCESS"}</span></div>
      {gate && <p><small>{gate.reason}</small></p>}
      <label>Account number (16 digits)
        <input value={account} onChange={e => setAccount(e.target.value)} placeholder="1234 5678 9012 3456" autoComplete="off"/></label>
      <button className="primary-button" onClick={signIn}>Sign in / refresh access</button>
      {accessMsg && <p role="status">{accessMsg}</p>}
    </section>
  </>;
}
