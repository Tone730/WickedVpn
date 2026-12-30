import { useEffect, useState } from "react";
import { Download, RefreshCw, X } from "lucide-react";

// v0.8.9 in-app auto-update (like WickedKlipz): the installed app checks the
// Tone730/WickedVpn GitHub Release feed on open (Settings toggle, ON by
// default at John's request), shows a banner when a newer version exists,
// and downloads + installs ONLY on click. "Later" silences that version's
// banner; Settings always shows the state and a manual check button.
// Until the first GitHub Release is published, checks honestly report
// "no update published yet" — updates are not live before that release.
export type UpdateStatus = {
  state: string; version: string | null; currentVersion: string;
  notes: string; percent: number; error: string | null; message: string | null;
  autoCheck: boolean;
};

const L = (lang: string, en: string, es: string) => (lang === "es" ? es : en);

export function useUpdateStatus() {
  const [status, setStatus] = useState<UpdateStatus | null>(null);
  useEffect(() => {
    const d = (window as any).wickedDesktop;
    if (!d?.updateStatus) return;
    let live = true;
    d.updateStatus().then((s: UpdateStatus) => { if (live) setStatus(s); }).catch(() => {});
    const off = d.onUpdateStatus?.((s: UpdateStatus) => setStatus(s));
    return () => { live = false; if (typeof off === "function") off(); };
  }, []);
  return status;
}

function statusLine(lang: string, s: UpdateStatus): string {
  switch (s.state) {
    case "dev": return L(lang, "Updates work in the installed app.", "Las actualizaciones funcionan en la app instalada.");
    case "unconfigured": return L(lang, "Update feed is not set up in this build yet.", "El canal de actualizaciones aún no está en esta versión.");
    case "checking": return L(lang, "Checking for updates…", "Buscando actualizaciones…");
    case "current": return L(lang, `You're up to date (v${s.currentVersion}).`, `Estás al día (v${s.currentVersion}).`);
    case "empty": return L(lang, `No update published yet. You're on v${s.currentVersion}, the latest available build.`, `Aún no hay actualización publicada. Tienes v${s.currentVersion}.`);
    case "available": return L(lang, `Update available: v${s.version} (you have v${s.currentVersion}).`, `Actualización disponible: v${s.version} (tienes v${s.currentVersion}).`);
    case "downloading": return L(lang, `Downloading v${s.version}… ${s.percent}%`, `Descargando v${s.version}… ${s.percent}%`);
    case "ready": return L(lang, `v${s.version} is downloaded and ready. Restart to install — the tunnel disconnects first.`, `v${s.version} está descargada. Reinicia para instalar — el túnel se desconecta primero.`);
    case "error": return s.error || L(lang, "Update check failed.", "La búsqueda de actualizaciones falló.");
    default: return L(lang, `Version v${s.currentVersion}.`, `Versión v${s.currentVersion}.`);
  }
}

export function UpdateBanner({ lang, status }: { lang: string; status: UpdateStatus | null }) {
  const [dismissed, setDismissed] = useState(() => {
    try { return localStorage.getItem("wicked.updateLater") || ""; } catch { return ""; }
  });
  if (!status || (status.state !== "available" && status.state !== "ready" && status.state !== "downloading")) return null;
  if (status.state === "available" && dismissed === status.version) return null;
  const d = (window as any).wickedDesktop;
  const later = () => {
    try { localStorage.setItem("wicked.updateLater", status.version || ""); } catch {}
    setDismissed(status.version || "");
  };
  return <div className="module" role="status" aria-live="polite" style={{ borderColor: "rgba(74,222,128,.45)" }}>
    <div className="setting-row" style={{ borderBottom: "none" }}>
      <div>
        <b>{status.state === "ready"
          ? L(lang, `Update v${status.version} ready`, `Actualización v${status.version} lista`)
          : L(lang, `Update available: v${status.version}`, `Actualización disponible: v${status.version}`)}</b>
        <small>{statusLine(lang, status)}{status.message ? ` ${status.message}` : ""}</small>
        {status.notes && <small style={{ whiteSpace: "pre-wrap" }}>{status.notes.slice(0, 400)}</small>}
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {status.state === "available" && <button className="outline" style={{ width: "auto", marginTop: 0 }} onClick={() => d?.updateDownload?.()}>
          <Download size={14}/> {L(lang, "Update now", "Actualizar ahora")}</button>}
        {status.state === "ready" && <button className="outline" style={{ width: "auto", marginTop: 0 }} onClick={() => d?.updateInstall?.()}>
          <RefreshCw size={14}/> {L(lang, "Restart & install", "Reiniciar e instalar")}</button>}
        {status.state === "available" && <button className="outline" style={{ width: "auto", marginTop: 0 }} onClick={later}>
          <X size={14}/> {L(lang, "Later", "Después")}</button>}
      </div>
    </div>
  </div>;
}

export function UpdateSettingsRow({ lang, status, autoCheck, onToggle }: {
  lang: string; status: UpdateStatus | null; autoCheck: boolean; onToggle: () => void;
}) {
  const d = (window as any).wickedDesktop;
  return <>
    <div className="setting-row">
      <div>
        <b>{L(lang, "Check for updates on open", "Buscar actualizaciones al abrir")}</b>
        <small>{L(lang,
          "ON by default. Checks GitHub when the app opens and tells you when a new version is out. Download and install only happen when you click — never by themselves.",
          "ACTIVADO por defecto. Busca en GitHub al abrir y te avisa de versiones nuevas. Descargar e instalar solo pasa cuando tú tocas.")}</small>
      </div>
      <button className={autoCheck ? "switch-control on" : "switch-control"} aria-pressed={autoCheck}
        aria-label="Toggle update check on open" onClick={onToggle}><i/></button>
    </div>
    <div className="setting-row">
      <div>
        <b>{L(lang, "Updates", "Actualizaciones")}</b>
        <small role="status">{status ? statusLine(lang, status) : L(lang, "Update status unavailable in this window.", "Estado no disponible en esta ventana.")}
          {status?.message ? ` ${status.message}` : ""}</small>
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button className="outline" style={{ width: "auto", marginTop: 0 }} onClick={() => d?.updateCheck?.()}>
          <RefreshCw size={14}/> {L(lang, "Check now", "Buscar ahora")}</button>
        {status?.state === "available" && <button className="outline" style={{ width: "auto", marginTop: 0 }} onClick={() => d?.updateDownload?.()}>
          <Download size={14}/> {L(lang, "Update now", "Actualizar ahora")}</button>}
        {status?.state === "ready" && <button className="outline" style={{ width: "auto", marginTop: 0 }} onClick={() => d?.updateInstall?.()}>
          <RefreshCw size={14}/> {L(lang, "Restart & install", "Reiniciar e instalar")}</button>}
      </div>
    </div>
  </>;
}
