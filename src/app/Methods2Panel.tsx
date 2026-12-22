import { useState } from "react";
import { METHOD_PINS, NATIVE_METHODS, GAP_LIST, checkOpenVpnConnect,
  parseAmneziaWgConfig, checkNativeConnect, parseMethodState,
  parseNativeResult, t13, type NativeKind } from "../lib/methods2";
import type { Lang } from "../lib/enhance2";

// v0.4.5: OpenVPN + AmneziaWG bundled engines, IKEv2/SSTP Windows native,
// honest gap list. Connected/ready only from real service state.
export function Methods2Panel({ lang }: { lang: Lang }) {
  const es = lang === "es";
  const [ovpn, setOvpn] = useState(""); const [awg, setAwg] = useState("");
  const [kind, setKind] = useState<NativeKind>("ikev2");
  const [host, setHost] = useState(""); const [user, setUser] = useState(""); const [pass, setPass] = useState("");
  const [msg, setMsg] = useState(""); const [busy, setBusy] = useState(false);
  const d = () => (window as any).wickedDesktop;
  async function call(fn: string, arg?: string) {
    if (!d()?.[fn]) { setMsg(es ? "Necesita la app de escritorio (EXE)." : "Needs the desktop app (EXE)."); return null; }
    setBusy(true);
    try { const r = await d()[fn](arg); setMsg(`${fn}: ${r?.detail ?? r?.errorCode ?? (r?.success ? "ok" : "failed")}`); return r; }
    catch { setMsg(es ? "Servicio no disponible." : "Service unavailable."); return null; }
    finally { setBusy(false); }
  }
  const ovpnCheck = ovpn ? checkOpenVpnConnect(ovpn) : null;
  const awgCheck = awg ? parseAmneziaWgConfig(awg) : null;
  return <section className="module">
    <div className="module-title"><div><h2>{t13(lang, "title")}</h2>
      <p>{t13(lang, "honest")}</p></div><span className="data-tag">v0.4.5</span></div>
    {METHOD_PINS.map(m => <div className="setting-row" key={m.id}><div>
      <b>{m.name} {m.version}</b><small>{m.license} · SHA-256 pinned · {m.note}</small></div></div>)}
    <h3>OpenVPN (.ovpn)</h3>
    <textarea value={ovpn} onChange={e => setOvpn(e.target.value)} rows={5} style={{ width: "100%" }}
      placeholder={"client\nremote vpn.example.com 1194\nproto udp\n<ca>…</ca>"} aria-label="OpenVPN config" />
    {ovpnCheck && <p><small>{ovpnCheck.ok ? `✓ ${ovpnCheck.remote}:${ovpnCheck.port}/${ovpnCheck.proto} — ${ovpnCheck.note}` : `✗ ${ovpnCheck.error}`}</small></p>}
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
      <button className="outline" disabled={busy} onClick={() => ovpnCheck?.ok ? call("openVpnStart", ovpn)
        : setMsg(es ? "Pega primero un .ovpn válido (o impórtalo desde Conectar en Inicio: Proton/Windscribe/Calyx/Riseup/VPN Gate)." : "Paste a valid .ovpn first — or import one from Connect on Overview (Proton/Windscribe/Calyx/Riseup/VPN Gate). Nothing was started.")}>
        {es ? "Conectar OpenVPN" : "Connect OpenVPN"}</button>
      <button className="outline" disabled={busy} onClick={() => call("openVpnStatus")}>Status</button>
      <button className="outline" disabled={busy} onClick={() => call("openVpnStop")}>
        {es ? "Desconectar" : "Disconnect"}</button>
    </div>
    <h3>AmneziaWG (.conf)</h3>
    <textarea value={awg} onChange={e => setAwg(e.target.value)} rows={5} style={{ width: "100%" }}
      placeholder={"[Interface]\nPrivateKey = …\nJc = 4\nJmin = 40\nJmax = 70\n[Peer]\nPublicKey = …\nEndpoint = host:51820\nAllowedIPs = 0.0.0.0/0, ::/0"} aria-label="AmneziaWG config" />
    {awgCheck && <p><small>{awgCheck.ok
      ? `✓ ${awgCheck.endpoint} · params ${Object.keys(awgCheck.params).join(",") || "none (plain WG)"}${awgCheck.fullTunnel ? " · full tunnel" : " · ⚠️ not full tunnel"}`
      : `✗ ${awgCheck.error}`}</small></p>}
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
      <button className="outline" disabled={busy} onClick={() => awgCheck?.ok ? call("amneziaStart", awg)
        : setMsg(es ? "Pega primero una config AmneziaWG válida (o impórtala desde Conectar en Inicio)." : "Paste a valid AmneziaWG config first — or import one from Connect on Overview. Nothing was started.")}>
        {es ? "Conectar AmneziaWG" : "Connect AmneziaWG"}</button>
      <button className="outline" disabled={busy} onClick={() => call("amneziaStatus")}>Status</button>
      <button className="outline" disabled={busy} onClick={() => call("amneziaStop")}>
        {es ? "Desconectar" : "Disconnect"}</button>
    </div>
    <h3>IKEv2 / SSTP (Windows native)</h3>
    {NATIVE_METHODS.map(m => <p key={m.id}><small><b>{m.name}</b> · {m.transport} — {m.note}</small></p>)}
    <div className="form-grid">
      <label>{es ? "Método" : "Method"}<select value={kind} onChange={e => setKind(e.target.value as NativeKind)}>
        <option value="ikev2">IKEv2</option><option value="sstp">SSTP</option></select></label>
      <label>{es ? "Servidor" : "Server"}<input value={host} onChange={e => setHost(e.target.value)} placeholder="vpn.example.com" /></label>
      <label>{es ? "Usuario" : "Username"}<input value={user} onChange={e => setUser(e.target.value)} autoComplete="off" /></label>
      <label>{es ? "Contraseña" : "Password"}<input type="password" value={pass} onChange={e => setPass(e.target.value)} autoComplete="off" /></label>
    </div>
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
      <button className="outline" disabled={busy} onClick={async () => {
        const c = checkNativeConnect(kind, host, user, pass);
        if (!c.ok) { setMsg("✗ " + c.error); return; }
        await call("nativeConnect", JSON.stringify({ kind, host, username: user, password: pass }));
        setPass("");
      }}>{es ? "Conectar" : "Connect"} {kind.toUpperCase()}</button>
      <button className="outline" disabled={busy} onClick={() => call("nativeStatus", kind)}>Status</button>
      <button className="outline" disabled={busy} onClick={() => call("nativeDisconnect", kind)}>
        {es ? "Desconectar" : "Disconnect"}</button>
    </div>
    {msg && <p><small>{msg}</small></p>}
    <h3>{t13(lang, "gaps")}</h3>
    {GAP_LIST.map(g => <div className="setting-row" key={g.id}><div>
      <b>{g.area}: {g.need}</b><small>{es ? "Quién" : "Owner"}: {g.owner} · {es ? "Bloquea" : "Blocks"}: {g.blocks}</small></div></div>)}
  </section>;
}
export { parseMethodState, parseNativeResult };
