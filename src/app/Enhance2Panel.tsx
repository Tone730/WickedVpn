import { useState } from "react";
import { Keyboard, Sparkles, X } from "lucide-react";
import { ONBOARDING_STEPS, SHORTCUTS, sanitizeOnboarding, t, type Lang } from "../lib/enhance2";

export function loadOnboarding() {
  try { return sanitizeOnboarding(JSON.parse(localStorage.getItem("wicked.onboarding") || "null")); }
  catch { return { done: false, step: 0 }; }
}
export function saveOnboarding(v: { done: boolean; step: number }) {
  try { localStorage.setItem("wicked.onboarding", JSON.stringify(v)); } catch { /* private mode */ }
}

export function OnboardingWizard({ lang, onClose }: { lang: Lang; onClose: () => void }) {
  const [step, setStep] = useState(() => loadOnboarding().step);
  const finish = () => { saveOnboarding({ done: true, step: 0 }); onClose(); };
  const s = ONBOARDING_STEPS[step];
  return (
    <div role="dialog" aria-modal="true" aria-label={t(lang, "welcome")}
      style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.6)", display: "grid", placeItems: "center", zIndex: 50 }}>
      <section className="module" style={{ maxWidth: 480, width: "92%" }}>
        <div className="module-title"><div><h2><Sparkles size={17} /> {s.title}</h2><p>{s.body}</p></div>
          <button className="icon-btn" aria-label="Close onboarding" onClick={finish}><X size={16} /></button></div>
        <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 10 }}>
          <small>Step {step + 1} / {ONBOARDING_STEPS.length}</small>
          <span style={{ flex: 1 }} />
          {step > 0 && <button className="outline" style={{ width: "auto", marginTop: 0 }} onClick={() => setStep(step - 1)}>Back</button>}
          {step < ONBOARDING_STEPS.length - 1
            ? <button className="primary-action" onClick={() => { setStep(step + 1); saveOnboarding({ done: false, step: step + 1 }); }}>Next</button>
            : <button className="primary-action" onClick={finish}>Done</button>}
          <button className="outline" style={{ width: "auto", marginTop: 0 }} onClick={finish}>Skip</button>
        </div>
      </section>
    </div>
  );
}

export function ShortcutsDialog({ lang, onClose }: { lang: Lang; onClose: () => void }) {
  return (
    <div role="dialog" aria-modal="true" aria-label={t(lang, "shortcuts")}
      style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.6)", display: "grid", placeItems: "center", zIndex: 50 }}>
      <section className="module" style={{ maxWidth: 480, width: "92%" }}>
        <div className="module-title"><div><h2><Keyboard size={17} /> {t(lang, "shortcuts")}</h2></div>
          <button className="icon-btn" aria-label="Close shortcuts" onClick={onClose}><X size={16} /></button></div>
        {SHORTCUTS.map(s => (
          <div className="setting-row" key={s.keys}><div><b>{s.keys}</b><small>{s.action}</small></div></div>
        ))}
      </section>
    </div>
  );
}
