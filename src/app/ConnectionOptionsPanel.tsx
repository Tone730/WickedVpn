import { useState } from "react";
import { loadConnectionOptions, type ConnectionOptions } from "../lib/connection-options";
import type { Lang } from "../lib/enhance2";

// v0.8.7: Advanced connection options. Every toggle OFF by default;
// they only change the NEXT connect to the Wicked server and never
// replace the main one-tap CONNECT.
export function ConnectionOptionsPanel({ lang }: { lang: Lang }) {
  const [opts, setOpts] = useState<ConnectionOptions>(loadConnectionOptions);
  const es = lang === "es";
  const set = (k: keyof ConnectionOptions) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const next = { ...opts, [k]: e.target.checked };
    setOpts(next);
    try { localStorage.setItem("wicked.connectionOptions", JSON.stringify(next)); } catch { /* session only */ }
  };
  const row = (k: keyof ConnectionOptions, title: string, body: string) => (
    <label style={{ display: "block", padding: "8px 0" }}>
      <input type="checkbox" checked={opts[k]} onChange={set(k)} /> <b>{title}</b>
      <small style={{ display: "block", opacity: 0.8 }}>{body}</small>
    </label>
  );
  return <section className="module">
    <div className="module-title"><div>
      <h2>{es ? "Opciones de conexión" : "Connection options"}</h2>
      <p>{es ? "Todo apagado por defecto. Se aplica en la próxima conexión a tu servidor Wicked."
             : "All off by default. Applies on the next connect to your Wicked server."}</p>
    </div><span className="data-tag">ADVANCED</span></div>
    {row("tcpFallback",
      es ? "Modo TCP 443 (redes que bloquean UDP)" : "TCP 443 mode (networks that block UDP)",
      es ? "Para Wi-Fi de hotel/escuela/trabajo que bloquea el túnel normal. Más lento. Necesita la actualización del servidor v0.8.7."
         : "For hotel/school/work Wi-Fi that blocks the normal tunnel. Slower. Needs the v0.8.7 server update.")}
    {row("adBlockDns",
      es ? "Bloquear anuncios y rastreadores (DNS)" : "Block ads & trackers (DNS)",
      es ? "Usa DNS que filtra anuncios dentro del túnel. Algunos sitios pueden verse distintos."
         : "Uses ad-filtering DNS inside the tunnel. Some sites may look different.")}
    {row("allowLan",
      es ? "Permitir red local (impresora/NAS)" : "Allow local network (printer/NAS)",
      es ? "Tu red de casa sigue accesible mientras el resto va por el túnel."
         : "Your home network stays reachable while everything else uses the tunnel.")}
    {row("compatMtu",
      es ? "MTU de compatibilidad (1280)" : "Compatibility MTU (1280)",
      es ? "Solo si las páginas cargan a medias en alguna red. Normalmente déjalo apagado."
         : "Only if pages half-load on some network. Normally leave it off.")}
  </section>;
}
