import { useEffect, useRef, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { maskIp, REVEAL_MS } from "../lib/ip-privacy";

// v0.8.6: real IP / location hidden by default. Click to reveal,
// click again to hide, auto re-hide after REVEAL_MS and on unmount
// (navigation away). Screenshots of the app never expose the real IP.
export function useReveal(): [boolean, () => void] {
  const [revealed, setRevealed] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const toggle = () => setRevealed(v => {
    window.clearTimeout(timer.current);
    if (!v) timer.current = window.setTimeout(() => setRevealed(false), REVEAL_MS);
    return !v;
  });
  return [revealed, toggle];
}

export function MaskedIp({ ip, detail, lang }: { ip: string; detail?: string; lang?: string }) {
  const [revealed, toggle] = useReveal();
  const es = lang === "es";
  return <span>
    <button type="button" className="outline" style={{ width: "auto", marginTop: 0, padding: "2px 10px" }}
      aria-pressed={revealed}
      aria-label={revealed
        ? (es ? "Ocultar mi IP real" : "Hide my real IP")
        : (es ? "Mostrar mi IP real" : "Show my real IP")}
      title={revealed
        ? (es ? "Clic para ocultar" : "Click to hide")
        : (es ? "IP real oculta — clic para ver" : "Real IP hidden — click to see")}
      onClick={toggle}>
      {revealed ? <EyeOff size={13}/> : <Eye size={13}/>} {revealed ? ip : maskIp(ip)}
    </button>
    {detail ? <span> · {revealed ? detail : (es ? "ubicación oculta" : "location hidden")}</span> : null}
  </span>;
}
