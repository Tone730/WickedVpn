import { useEffect, useState } from "react";
import { parseWireGuardConfig, generateAccountId, mergeVpnSettings, type VpnSettings } from "../lib/vpn-core";
// Advanced VPN controls. Preferences only until the Windows service enforces
// them — every toggle defaults OFF and the UI says so plainly.
const TOGGLES: [keyof VpnSettings, string, string][] = [
  ["killSwitch","Kill switch","Block all traffic if the tunnel drops (needs WFP service)."],
  ["dnsLeakProtection","DNS leak protection","Force DNS through the tunnel resolver."],
  ["ipv6Block","Block IPv6 outside tunnel","Prevent IPv6 leaks when the tunnel is IPv4-only."],
  ["multihop","Multi-hop","Entry server → exit server (needs 2 real servers)."],
  ["obfuscation","Obfuscation","Mask WireGuard traffic (WG-over-TCP/Shadowsocks/QUIC style)."],
  ["splitTunnel","Split tunneling","Listed apps bypass the tunnel — they see your real IP."],
  ["lanAccess","Local network access","Reach printers/NAS on your LAN while connected."],
  ["portForwarding","Port forwarding","Open an inbound port (server must support it; risk disclosed)."],
  ["quantumResistantPsk","Quantum-resistant PSK","Extra pre-shared key layer on WireGuard."],
  ["trackerBlocking","Tracker & malware blocking","DNS blocklists inside the tunnel."],
];
export default function VpnControls(){
  const [s,setS]=useState<VpnSettings>(()=>{try{return mergeVpnSettings(JSON.parse(localStorage.getItem("wicked.vpnSettings")||"{}"))}catch{return mergeVpnSettings({})}});
  const [wg,setWg]=useState(""),[wgMsg,setWgMsg]=useState(""),[account,setAccount]=useState(()=>localStorage.getItem("wicked.accountId")||"");
  const [probeHost,setProbeHost]=useState(""),[probeMsg,setProbeMsg]=useState("");
  useEffect(()=>{localStorage.setItem("wicked.vpnSettings",JSON.stringify(s))},[s]);
  const flip=(k:keyof VpnSettings)=>setS(v=>({...v,[k]:!v[k]}));
  const importWg=()=>{const r=parseWireGuardConfig(wg);
    setWgMsg(r.ok&&r.summary?`Valid WireGuard config: endpoint ${r.summary.endpoint}, ${r.summary.fullTunnel?"full tunnel":"split tunnel"}, DNS ${r.summary.dns.join(", ")||"none"}. Private key was NOT saved — the service vault will hold it once wired.`:"Invalid: "+r.errors.join(" "));
    if(r.ok)setWg("");};
  const probe=async()=>{const m=probeHost.trim().match(/^([a-zA-Z0-9.-]+):(\d{1,5})$/);
    if(!m){setProbeMsg("Enter host:port of a real server you own or trust.");return;}
    if(!window.wickedDesktop?.probe){setProbeMsg("Latency probe needs the desktop app.");return;}
    setProbeMsg("Probing…");try{const r=await window.wickedDesktop.probe(m[1],Number(m[2]));
      setProbeMsg(r.ok?`TCP connect latency: ${r.ms} ms`:`Probe failed: ${r.error}`);}catch{setProbeMsg("Probe failed.");}};
  return <section className="module"><div className="module-title"><div><h2>VPN controls</h2>
    <p>Preferences saved locally. Enforcement needs the Wicked Core service + real servers — nothing here protects traffic yet.</p></div>
    <span className="data-tag">ENGINE REQUIRED</span></div>
    <div className="setting-row"><div><b>Protocol</b><small>WireGuard is fastest; OpenVPN is the fallback; VpnHood is the current engine.</small></div>
      <select value={s.protocol} onChange={e=>setS(v=>({...v,protocol:e.target.value as VpnSettings["protocol"]}))}>
      <option value="wireguard">WireGuard</option><option value="openvpn">OpenVPN</option><option value="vpnhood">VpnHood</option></select></div>
    {TOGGLES.map(([k,title,desc])=><div className="setting-row" key={k}><div><b>{title}</b><small>{desc}</small></div>
      <button className={s[k]?"switch-control on":"switch-control"} onClick={()=>flip(k)} aria-pressed={Boolean(s[k])} aria-label={"Toggle "+title}><i/></button></div>)}
    <div className="setting-row"><div><b>DNS mode</b><small>Tunnel DNS, or encrypted DoH/DoT, or custom resolver.</small></div>
      <select value={s.dnsMode} onChange={e=>setS(v=>({...v,dnsMode:e.target.value as VpnSettings["dnsMode"]}))}>
      <option value="tunnel">Tunnel DNS</option><option value="doh">DNS over HTTPS</option><option value="dot">DNS over TLS</option><option value="custom">Custom</option></select></div>
    <div className="setting-row"><div><b>Anonymous account number</b><small>{account||"None yet — Mullvad-style, no email. Local only until a backend exists."}</small></div>
      <button className="outline" onClick={()=>{const id=generateAccountId();setAccount(id);localStorage.setItem("wicked.accountId",id);}}>Generate</button></div>
    <div className="module-title"><div><h2>Import WireGuard config</h2><p>Paste a .conf from your own server. Parsed locally, private key never saved by the UI.</p></div></div>
    <textarea value={wg} onChange={e=>setWg(e.target.value)} rows={6} style={{width:"100%"}} placeholder="[Interface]&#10;PrivateKey = …"/>
    <button className="primary-action" onClick={importWg}>Validate config</button>
    {wgMsg&&<div className="module-foot">{wgMsg}</div>}
    <div className="module-title"><div><h2>Server latency probe</h2><p>Real TCP-connect timing to a server you specify. Sample locations have no host, so they cannot be probed.</p></div></div>
    <div className="form-grid"><label>HOST:PORT<input value={probeHost} onChange={e=>setProbeHost(e.target.value)} placeholder="vpn.example.com:51820"/></label></div>
    <button className="primary-action" onClick={probe}>Measure latency</button>
    {probeMsg&&<div className="module-foot">{probeMsg}</div>}
  </section>;
}
