// Connect must never be a dead button. When no real Wicked server exists yet,
// clicking Connect opens the free-tunnel chooser instead of doing nothing.
export type ConnectAction = "disconnect" | "connect-real" | "free-chooser" | "working";
export function connectAction(input: { connected: boolean; transitioning: boolean; busy: boolean; selectedSample: boolean | null }): ConnectAction {
  if (input.busy || input.transitioning) return "working";
  if (input.connected) return "disconnect";
  if (input.selectedSample === false) return "connect-real"; // verified real location
  return "free-chooser"; // nothing picked, or a sample location (never tunnels)
}
export const FREE_CONNECT_OPTIONS = [
  { id: "import", title: "Import a free config (fastest real tunnel)", body: "Free Proton VPN or hide.me account → download their WireGuard .conf → pick the file here. Connects through bundled WireGuard, handshake-verified.", url: "https://account.protonvpn.com/downloads", urlLabel: "Get free Proton config" },
  { id: "home", title: "Home server (free, no card)", body: "Your own PC/router as the server — residential IP, needs UDP port-forward. Guided wizard in Settings.", url: "", urlLabel: "" },
  { id: "tor", title: "Start Tor now (one click, no account)", body: "Bundled Tor starts client-only. Point your browser at SOCKS5h 127.0.0.1:9050 — slower, not a full-device VPN.", url: "", urlLabel: "" },
] as const;
export const CONNECT_NOTE = "No Wicked server is live yet, so sample locations can't tunnel. Pick a free path below — each one is real, none is faked.";
const STR = {
  en: { title: "Connect free — pick a real path", note: CONNECT_NOTE, importBtn: "Import .conf & connect", homeBtn: "Open home-server wizard", torBtn: "Start Tor", torStop: "Stop Tor" },
  es: { title: "Conéctate gratis — elige una ruta real", note: "Aún no hay servidor Wicked activo; las ubicaciones de muestra no conectan. Elige una ruta gratuita real.", importBtn: "Importar .conf y conectar", homeBtn: "Abrir asistente de servidor casero", torBtn: "Iniciar Tor", torStop: "Detener Tor" },
} as const;
export const t13 = (lang: string, k: keyof typeof STR.en) => (STR as any)[lang]?.[k] ?? STR.en[k];
