// v0.7.4 hour-round-5 pure logic: interactive premium glass VFX,
// map arc/pulse, connect sequence, themes, accessibility, performance.
// Decorative layers are pointer-events:none (test-enforced) — the
// v0.6.0 dead-CONNECT bug can never come back through an overlay.
export const THEMES = ["Dark", "Light", "Contrast", "System", "Wicked", "Ocean", "Violet"] as const;
export type ThemeName = (typeof THEMES)[number];
export function sanitizeTheme(v: unknown): ThemeName {
  return (THEMES as readonly string[]).includes(String(v)) ? (v as ThemeName) : "Dark";
}
/** Accent themes render on the dark glass base; Light/Contrast keep theirs. */
export function themeDataset(theme: ThemeName, systemLight: boolean): { theme: string; accent: string } {
  if (theme === "System") return { theme: systemLight ? "light" : "dark", accent: "wicked" };
  if (theme === "Light") return { theme: "light", accent: "wicked" };
  if (theme === "Contrast") return { theme: "contrast", accent: "wicked" };
  return { theme: "dark", accent: theme.toLowerCase() };
}
/** Animations ON only when user allows AND OS does not ask reduced motion. */
export function motionEnabled(userMotion: boolean, prefersReduced: boolean): boolean {
  return userMotion === true && prefersReduced !== true;
}
export type ConnectStep = { id: string; label: string; state: "done" | "active" | "todo" | "error" };
/** Honest connect sequence: steps reflect real phase, never fake progress. */
export function connectSequence(o: { phase: string; busy: boolean; connected: boolean; accountSaved: boolean; es?: boolean }): ConnectStep[] {
  const L = (en: string, es: string) => (o.es ? es : en);
  const labels: [string, string][] = [
    ["account", L("Account", "Cuenta")],
    ["provision", L("Wicked server", "Servidor Wicked")],
    ["handshake", L("Handshake", "Handshake")],
    ["protected", L("Protected", "Protegido")],
  ];
  const working = o.busy || o.phase === "connecting";
  const faulted = o.phase === "faulted" || o.phase === "unavailable";
  return labels.map(([id, label], i) => {
    let state: ConnectStep["state"] = "todo";
    if (o.connected) state = "done";
    else if (faulted) state = i === 0 && o.accountSaved ? "done" : i === 1 ? "error" : "todo";
    else if (working) state = i === 0 ? "done" : i === 1 ? "active" : "todo";
    else if (o.accountSaved && i === 0) state = "done";
    return { id, label, state };
  });
}
export function connectProgress(steps: ConnectStep[]): number {
  if (!steps.length) return 0;
  const done = steps.filter(s => s.state === "done").length;
  const active = steps.some(s => s.state === "active") ? 0.5 : 0;
  return Math.min(100, Math.round(((done + active) / steps.length) * 100));
}
/** Pointer tilt for glass shine, clamped so it never feels broken. */
export function tiltVars(x: number, y: number, w: number, h: number): { mx: string; my: string; rx: string; ry: string } {
  const px = w > 0 ? Math.max(0, Math.min(1, x / w)) : 0.5;
  const py = h > 0 ? Math.max(0, Math.min(1, y / h)) : 0.5;
  return {
    mx: `${Math.round(px * 100)}%`, my: `${Math.round(py * 100)}%`,
    rx: `${((0.5 - py) * 4).toFixed(2)}deg`, ry: `${((px - 0.5) * 5).toFixed(2)}deg`,
  };
}
/** Smooth map zoom interpolation (easeOutCubic), instant if reduced. */
export function easeZoom(from: number, to: number, t: number): number {
  const k = Math.max(0, Math.min(1, t));
  const e = 1 - Math.pow(1 - k, 3);
  return from + (to - from) * e;
}
export const staggerDelay = (i: number): string => `${Math.min(i, 8) * 55}ms`;
