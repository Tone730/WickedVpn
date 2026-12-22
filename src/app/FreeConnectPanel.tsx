import { useRef, useState } from "react";
import { FREE_CONNECT_OPTIONS, t13 } from "../lib/connect";
import { parseWireGuardConfig } from "../lib/vpn-core";
import type { Lang } from "../lib/enhance2";

export function FreeConnectPanel({ lang, onGoSettings }: { lang: Lang; onGoSettings: () => void }) {
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const importFile = async (f: File) => {
    setBusy(true); setMsg("");
    try {
      const text = await f.text();
      const v = parseWireGuardConfig(text);
      if (!v.ok) throw new Error("That config was refused: " + v.errors.join("; "));
      if (!window.wickedDesktop?.connectWireGuard) throw new Error("Desktop service bridge unavailable — install the EXE.");
      const r: any = await window.wickedDesktop.connectWireGuard(text, (() => { try { return localStorage.getItem("wicked.killSwitchOptIn") === "1"; } catch { return false; } })());
      if (r && r.success === false) throw new Error("Service refused: " + (r.errorCode || "unknown") + ". No tunnel is active — check the config is fresh and UDP isn't blocked.");
      setMsg("Tunnel starting — watch the status above; Connected only shows after a real handshake. Then check your IP on the map.");
    } catch (e: any) { setMsg(e?.message || "Import failed. No tunnel is active."); }
    finally { setBusy(false); }
  };
  const tor = async (start: boolean) => {
    setBusy(true); setMsg("");
    try {
      const d: any = window.wickedDesktop;
      const fn = start ? d?.torStart : d?.torStop;
      if (!fn) throw new Error("Tor bridge unavailable in this build — install the current EXE.");
      const r: any = await fn();
      setMsg(start ? `Tor: ${r?.detail || r?.errorCode || "starting"} — ready only at Bootstrapped 100%. Browser proxy: SOCKS5h 127.0.0.1:9050.`
                   : `Tor stopped: ${r?.detail || "ok"}.`);
    } catch (e: any) { setMsg(e?.message || "Tor failed to start."); }
    finally { setBusy(false); }
  };

  return <div className="free-connect" role="region" aria-label={t13(lang, "title")}>
    <b>{t13(lang, "title")}</b>
    <small>{t13(lang, "note")}</small>
    {FREE_CONNECT_OPTIONS.map(o => <div key={o.id} className="free-option">
      <span><b>{o.title}</b><small>{o.body}</small></span>
      {o.id === "import" && <span>
        <button className="outline" disabled={busy} onClick={() => fileRef.current?.click()}>{t13(lang, "importBtn")}</button>
        <a href={o.url} target="_blank" rel="noreferrer">{o.urlLabel} ↗</a>
        <input ref={fileRef} type="file" accept=".conf,text/plain" hidden aria-label="WireGuard config file"
          onChange={e => { const f = e.target.files?.[0]; if (f) void importFile(f); e.target.value = ""; }} />
      </span>}
      {o.id === "home" && <button className="outline" onClick={onGoSettings}>{t13(lang, "homeBtn")}</button>}
      {o.id === "tor" && <span>
        <button className="outline" disabled={busy} onClick={() => void tor(true)}>{t13(lang, "torBtn")}</button>
        <button className="outline" disabled={busy} onClick={() => void tor(false)}>{t13(lang, "torStop")}</button>
      </span>}
    </div>)}
    {msg && <small role="status">{msg}</small>}
  </div>;
}
