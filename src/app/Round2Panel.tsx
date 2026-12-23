import { useState } from "react";
import { Gauge, RefreshCw, ShieldCheck, Server } from "lucide-react";
import { APP_VERSION, WICKED_BACKEND, RELEASES_API, RELEASES_PAGE,
  mbps, speedVerdict, updateVerdict, killProofVerdict } from "../lib/round2";
import type { Lang } from "../lib/enhance2";

// v0.7.2: real tools, polished. Speed = real bytes from John's own server.
// Update = real GitHub release check. Kill proof = policy read-back + a
// real blocked-fetch test. Admin = live backend health, honest.
export function Round2Panel({ lang }: { lang: Lang }) {
  const es = lang === "es";
  const L = (en: string, s: string) => es ? s : en;
  const [busy, setBusy] = useState("");
  const [speed, setSpeed] = useState("");
  const [update, setUpdate] = useState("");
  const [kill, setKill] = useState("");
  const [admin, setAdmin] = useState("");

  const runSpeed = async () => {
    setBusy("speed"); setSpeed(L("Measuring against your Wicked server…", "Midiendo contra tu servidor Wicked…"));
    try {
      const t0 = performance.now();
      await fetch(`${WICKED_BACKEND}/health`, { cache: "no-store", signal: AbortSignal.timeout(8000) });
      const ping = performance.now() - t0;
      const t1 = performance.now();
      const r = await fetch(`${WICKED_BACKEND}/speedtest?bytes=3000000`,
        { cache: "no-store", signal: AbortSignal.timeout(30000) });
      if (!r.ok) throw new Error(String(r.status));
      const buf = await r.arrayBuffer();
      setSpeed(speedVerdict(mbps(buf.byteLength, performance.now() - t1), ping, es));
    } catch { setSpeed(L("Speed test failed — server unreachable. Check connection, retry.",
      "Prueba falló — servidor inalcanzable. Revisa la conexión y reintenta.")); }
    finally { setBusy(""); }
  };
  const runUpdate = async () => {
    setBusy("update"); setUpdate(L("Checking GitHub releases…", "Comprobando versiones en GitHub…"));
    try {
      const r = await fetch(RELEASES_API, { signal: AbortSignal.timeout(8000),
        headers: { accept: "application/vnd.github+json" } });
      const tag = r.ok ? (await r.json())?.tag_name ?? null : null;
      setUpdate(updateVerdict(APP_VERSION, tag, es).text);
    } catch { setUpdate(updateVerdict(APP_VERSION, null, es).text); }
    finally { setBusy(""); }
  };
  const runKillProof = async () => {
    setBusy("kill");
    setKill(L("Reading kill-switch policy… (run this with tunnel DOWN)",
      "Leyendo la política de corte… (hazlo con el túnel APAGADO)"));
    try {
      const d = window.wickedDesktop as any;
      const st = await d?.killSwitchStatus?.();
      const policyActive = st ? Boolean(st.success && /active|on|installed/i.test(String(st.detail ?? st.state ?? ""))) : null;
      let fetchBlocked: boolean | null = null;
      try {
        await fetch(`${WICKED_BACKEND}/health`, { cache: "no-store", signal: AbortSignal.timeout(4000) });
        fetchBlocked = false;
      } catch { fetchBlocked = true; }
      setKill(killProofVerdict({ policyActive, fetchBlocked }, es).text);
    } catch { setKill(killProofVerdict({ policyActive: null, fetchBlocked: null }, es).text); }
    finally { setBusy(""); }
  };
  const runAdmin = async () => {
    setBusy("admin"); setAdmin(L("Checking live server…", "Comprobando el servidor en vivo…"));
    try {
      const r = await fetch(`${WICKED_BACKEND}/health`, { cache: "no-store", signal: AbortSignal.timeout(8000) });
      const h = await r.json();
      setAdmin(r.ok
        ? L(`Server LIVE · backend v${h.version ?? "?"} · directory ${h.directorySample ? "sample" : "real"}. Admin panel uses this same server.`,
            `Servidor EN VIVO · backend v${h.version ?? "?"} · directorio ${h.directorySample ? "muestra" : "real"}. El panel admin usa este servidor.`)
        : L("Server answered with an error — check the admin panel.", "El servidor respondió con error — revisa el panel admin."));
    } catch { setAdmin(L("Server unreachable right now.", "Servidor inalcanzable ahora.")); }
    finally { setBusy(""); }
  };

  const row = (icon: any, title: string, body: string, btn: string, fn: () => void, out: string, key: string) => (
    <div className="setting-row" key={key}>
      <div><b>{icon} {title}</b><small>{out || body}</small></div>
      <button className="outline" style={{ width: "auto", marginTop: 0 }}
        disabled={busy !== ""} onClick={() => void fn()}>
        {busy === key ? L("Working…", "Trabajando…") : btn}</button>
    </div>);
  return <section className="module">
    <div className="module-title"><div>
      <h2>{L("Tools that prove it", "Herramientas que lo prueban")}</h2>
      <p>{L("Real measurements against your own server. Nothing faked, nothing estimated.",
        "Mediciones reales contra tu propio servidor. Nada falso, nada estimado.")}</p>
    </div><span className="data-tag">v{APP_VERSION}</span></div>
    {row(<Gauge size={15} />, L("Speed test", "Prueba de velocidad"),
      L("Downloads 3 MB from your Wicked server and measures it.", "Descarga 3 MB de tu servidor Wicked y lo mide."),
      L("Run", "Ejecutar"), runSpeed, speed, "speed")}
    {row(<RefreshCw size={15} />, L("Check for updates", "Buscar actualizaciones"),
      L("Compares this version with the latest GitHub release.", "Compara esta versión con la última en GitHub."),
      L("Check", "Comprobar"), runUpdate, update, "update")}
    {update.includes("available") || update.includes("disponible")
      ? <div className="module-foot"><a href={RELEASES_PAGE} target="_blank" rel="noreferrer">
          {L("Download the update", "Descargar la actualización")}</a></div> : null}
    {row(<ShieldCheck size={15} />, L("Kill-switch proof", "Prueba del kill switch"),
      L("With tunnel down: policy must be active AND traffic blocked to pass.",
        "Con el túnel apagado: la política debe estar activa Y el tráfico bloqueado."),
      L("Prove it", "Probar"), runKillProof, kill, "kill")}
    {row(<Server size={15} />, L("Server & admin", "Servidor y admin"),
      L("Live health of your IONOS server; admin panel is wired to it.",
        "Salud en vivo de tu servidor IONOS; el panel admin está conectado a él."),
      L("Check", "Comprobar"), runAdmin, admin, "admin")}
  </section>;
}
