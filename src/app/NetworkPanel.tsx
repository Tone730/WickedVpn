import { useEffect, useRef, useState } from "react";
import { formatBytes, throughputMbps, tNet } from "../lib/network";
// Live connection stats: polls service status (real wg dump server-side),
// shows handshake age + rx/tx + throughput. No fake numbers when absent.
export function NetworkPanel({ lang }: { lang: string }) {
  const [s, setS] = useState<any>(null); const prev = useRef<any>(null); const [rate, setRate] = useState({ down: 0, up: 0 });
  useEffect(() => {
    let active = true;
    const poll = async () => {
      try {
        const r = await window.wickedDesktop?.status(); if (!active || !r) return;
        const st: any = r.status; setS(st);
        if (typeof st?.rxBytes === "number") {
          const cur = { rx: st.rxBytes, tx: st.txBytes || 0, at: Date.now() };
          if (prev.current) setRate(throughputMbps(prev.current, cur));
          prev.current = cur;
        }
      } catch { if (active) setS(null); }
    };
    void poll(); const id = window.setInterval(poll, 2000);
    return () => { active = false; window.clearInterval(id); };
  }, []);
  const hsAge = s?.lastHandshakeAt ? Math.max(0, Math.round((Date.now() - Date.parse(s.lastHandshakeAt)) / 1000)) : null;
  return <section className="module"><div className="module-title"><div><h2>{tNet(lang, "title")}</h2>
    <p>{tNet(lang, "bundled")} {tNet(lang, "stats")}</p></div><span className="status-pill">{s?.phase?.toUpperCase() || "UNKNOWN"}</span></div>
    <div className="setting-row"><div><b>Handshake</b><small>{hsAge === null ? "No handshake reported yet" : `${hsAge}s ago`}{s?.endpoint ? ` · ${s.endpoint}` : ""}</small></div><b>{s?.killSwitchActive ? "Kill switch ON" : "Kill switch gated"}</b></div>
    <div className="setting-row"><div><b>Traffic</b><small>↓ {formatBytes(s?.rxBytes ?? NaN)} · ↑ {formatBytes(s?.txBytes ?? NaN)}</small></div><b>{rate.down.toFixed(1)} / {rate.up.toFixed(1)} Mbps</b></div>
    <p><small>{tNet(lang, "reconnectNote")} {tNet(lang, "dnsNote")} {tNet(lang, "ksNote")}</small></p></section>;
}
