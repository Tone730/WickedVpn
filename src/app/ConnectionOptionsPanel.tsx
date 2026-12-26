import { useState } from "react";
import { loadConnectionOptions, type ConnectionOptions } from "../lib/connection-options";
import type { Lang } from "../lib/enhance2";

// v0.8.7: separate Advanced options, same glassy setting-row style as
// the rest of the app. Every toggle OFF by default, one tap each, plain
// words. Simple mode and the main CONNECT button are untouched — these
// only change the next connect to the Wicked server.
export function ConnectionOptionsPanel({ lang }: { lang: Lang }) {
  const [opts, setOpts] = useState<ConnectionOptions>(loadConnectionOptions);
  const es = lang === "es";
  const toggle = (k: keyof ConnectionOptions) => () => {
    const next = { ...opts, [k]: !opts[k] };
    setOpts(next);
    try { localStorage.setItem("wicked.connectionOptions", JSON.stringify(next)); } catch { /* session only */ }
  };
  const row = (k: keyof ConnectionOptions, title: string, body: string) => (
    <div className="setting-row" key={k}>
      <div><b>{title}</b><small>{body}</small></div>
      <button className={opts[k] ? "switch-control on" : "switch-control"}
        onClick={toggle(k)} aria-pressed={opts[k]} aria-label={"Toggle " + title}><i /></button>
    </div>
  );
  return <section className="module">
    <div className="module-title"><div>
      <h2>{es ? "Opciones de conexión" : "Connection options"}</h2>
      <p>{es ? "Todo apagado por defecto. Tu CONNECT normal no cambia."
             : "All off by default. Your normal CONNECT does not change."}</p>
    </div><span className="data-tag">ADVANCED</span></div>
    {row("tcpFallback",
      es ? "Modo TCP 443" : "TCP 443 mode",
      es ? "Para Wi-Fi que bloquea el túnel normal (hotel, escuela, trabajo). Más lento."
         : "For Wi-Fi that blocks the normal tunnel (hotel, school, work). Slower.")}
    {row("adBlockDns",
      es ? "Bloquear anuncios" : "Block ads",
      es ? "Filtra anuncios y rastreadores mientras estás conectado."
         : "Filters ads and trackers while you are connected.")}
    {row("allowLan",
      es ? "Permitir red local" : "Allow local network",
      es ? "Tu impresora y aparatos de casa siguen accesibles."
         : "Your printer and home devices stay reachable.")}
    {row("compatMtu",
      es ? "Compatibilidad de red" : "Network compatibility",
      es ? "Solo si las páginas cargan a medias en alguna red."
         : "Only if pages half-load on some network.")}
  </section>;
}
