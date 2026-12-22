// v0.2.3 enhancements: pure, testable helpers. No secrets persisted here;
// managed-peer private keys live only in memory for the current session.
import type { HomeServerInput, WgKeyPair } from "./home-server";
import { sanitizePeerName } from "./enhance.ts";

export type Lang = "en" | "es";
export const STRINGS = {
  en: { overview: "Overview", locations: "Locations", proxy: "Proxy manager", security: "Security", settings: "Settings",
    connect: "CONNECT", disconnect: "DISCONNECT", working: "WORKING…", notConnected: "Not connected",
    connected: "Connected", chooseLocation: "Choose a location", language: "Language",
    disclaimer: "DEVELOPMENT BUILD · NO VPN TUNNEL OR SYSTEM PROTECTION IS ACTIVE UNTIL A SERVER IS PROVEN.",
    homeServer: "Home server (free, no card)", shortcuts: "Keyboard shortcuts", welcome: "Welcome to Wicked VPN",
    heading: "Your connection, under control.", simpleMode: "Simple mode", advancedMode: "Advanced mode",
    browse: "Browse", selectedLocation: "Selected location", connectionStatus: "Connection status",
    search: "Search country or city...", favoritesOnly: "Favorites only", select: "Select",
    preferences: "Application preferences", appearance: "Appearance", launch: "Launch on startup",
    reconnect: "Automatic reconnect", notifications: "Desktop notifications", diagnostics: "Share anonymous diagnostics",
    protection: "Protection controls", proxyProfiles: "Proxy profiles", addProxy: "Add proxy profile", saveProfile: "Save profile" },
  es: { overview: "Resumen", locations: "Ubicaciones", proxy: "Proxies", security: "Seguridad", settings: "Ajustes",
    connect: "CONECTAR", disconnect: "DESCONECTAR", working: "TRABAJANDO…", notConnected: "No conectado",
    connected: "Conectado", chooseLocation: "Elige una ubicación", language: "Idioma",
    disclaimer: "VERSIÓN EN DESARROLLO · SIN TÚNEL VPN NI PROTECCIÓN ACTIVA HASTA PROBAR UN SERVIDOR.",
    homeServer: "Servidor en casa (gratis, sin tarjeta)", shortcuts: "Atajos de teclado", welcome: "Bienvenido a Wicked VPN",
    heading: "Tu conexión, bajo control.", simpleMode: "Modo simple", advancedMode: "Modo avanzado",
    browse: "Explorar", selectedLocation: "Ubicación seleccionada", connectionStatus: "Estado de conexión",
    search: "Buscar país o ciudad...", favoritesOnly: "Solo favoritos", select: "Elegir",
    preferences: "Preferencias de la aplicación", appearance: "Apariencia", launch: "Iniciar con Windows",
    reconnect: "Reconexión automática", notifications: "Notificaciones", diagnostics: "Compartir diagnósticos anónimos",
    protection: "Controles de protección", proxyProfiles: "Perfiles proxy", addProxy: "Añadir perfil proxy", saveProfile: "Guardar perfil" },
} as const;
export type StringKey = keyof typeof STRINGS.en;
export function t(lang: Lang, key: StringKey): string { return STRINGS[lang][key] ?? STRINGS.en[key]; }
export function sanitizeLang(v: unknown): Lang { return v === "es" ? "es" : "en"; }

export const SHORTCUTS = [
  { keys: "Ctrl+1…5", action: "Switch page (Overview, Locations, Proxy, Security, Settings)" },
  { keys: "Ctrl+K", action: "Go to Locations and focus search" },
  { keys: "Ctrl+Enter", action: "Connect / disconnect" },
  { keys: "?", action: "Show keyboard shortcuts" },
  { keys: "Esc", action: "Close dialog" },
] as const;
export type ShortcutAction = "page-0" | "page-1" | "page-2" | "page-3" | "page-4" | "search" | "toggle-connect" | "help" | "close";
export function matchShortcut(e: { key: string; ctrlKey?: boolean; metaKey?: boolean; targetTag?: string }): ShortcutAction | null {
  const mod = Boolean(e.ctrlKey || e.metaKey);
  const typing = ["INPUT", "TEXTAREA", "SELECT"].includes(e.targetTag ?? "");
  if (e.key === "Escape") return "close";
  if (mod && /^[1-5]$/.test(e.key)) return `page-${Number(e.key) - 1}` as ShortcutAction;
  if (mod && e.key.toLowerCase() === "k") return "search";
  if (mod && e.key === "Enter") return "toggle-connect";
  if (!typing && !mod && e.key === "?") return "help";
  return null;
}

export const ONBOARDING_STEPS = [
  { title: "Welcome", body: "Wicked VPN is a development build. No tunnel protects you until a real server is proven on your PC." },
  { title: "Free home server", body: "Settings → Home server makes real WireGuard configs on this PC. No card, your residential IP. You forward one UDP port on your router." },
  { title: "Stay honest", body: "Sample locations are not real servers. Connect stays blocked until the kill switch is proven — the app says so instead of faking it." },
  { title: "Shortcuts & language", body: "Ctrl+1…5 switch pages, Ctrl+K searches locations, ? lists shortcuts. English/Español toggle is in Settings." },
] as const;
export function sanitizeOnboarding(raw: unknown): { done: boolean; step: number } {
  if (!raw || typeof raw !== "object") return { done: false, step: 0 };
  const r = raw as Record<string, unknown>;
  const step = Number.isInteger(r.step) ? Math.min(Math.max(r.step as number, 0), ONBOARDING_STEPS.length - 1) : 0;
  return { done: r.done === true, step };
}

// --- Managed home peers (session-only keys) ---
export type ManagedPeer = { name: string; ip: string; keys: WgKeyPair; capMbps: number; revoked: boolean };
export function validateCapMbps(v: number): string | null {
  if (!Number.isInteger(v) || v < 0 || v > 10000) return "Cap must be 0 (unlimited) or 1–10000 Mbps.";
  return null;
}
export function makeManagedPeers(peers: { name: string; keys: WgKeyPair }[]): ManagedPeer[] {
  if (peers.length > 50) throw new Error("Max 50 peers.");
  return peers.map((p, i) => ({ name: sanitizePeerName(p.name, i), ip: `10.66.66.${i + 2}`, keys: p.keys, capMbps: 0, revoked: false }));
}
export function revokePeer(peers: ManagedPeer[], name: string): ManagedPeer[] {
  return peers.map(p => p.name === name ? { ...p, revoked: true } : p);
}
export function rotatePeer(peers: ManagedPeer[], name: string, keys: WgKeyPair): ManagedPeer[] {
  // New keys, same IP/name/cap; old client config stops working once the
  // regenerated server config is applied.
  return peers.map(p => p.name === name ? { ...p, keys, revoked: false } : p);
}
export function setPeerCap(peers: ManagedPeer[], name: string, capMbps: number): ManagedPeer[] {
  if (validateCapMbps(capMbps)) throw new Error(validateCapMbps(capMbps)!);
  return peers.map(p => p.name === name ? { ...p, capMbps } : p);
}
/** Like buildMultiPeerConfigs, but revoked peers are excluded and caps are
 * recorded as comments. WireGuard itself has no per-peer bandwidth cap —
 * enforcement needs router QoS or the Wicked service, stated in the conf. */
export function buildManagedConfigs(input: HomeServerInput, server: WgKeyPair, peers: ManagedPeer[]) {
  const active = peers.filter(p => !p.revoked);
  if (!active.length) throw new Error("At least one active peer is required.");
  const host = input.endpointHost.trim();
  const serverConf = [
    "# WICKED VPN home server — paste into WireGuard for Windows (Add empty tunnel), Activate.",
    `# Router: forward UDP ${input.port} to this PC. CGNAT connections cannot host.`,
    "# Bandwidth caps below are records only: WireGuard cannot enforce them;",
    "# enforce with router QoS or the Wicked service when available.",
    "[Interface]", `PrivateKey = ${server.privateKey}`, "Address = 10.66.66.1/24", `ListenPort = ${input.port}`, "",
    ...active.flatMap(p => ["[Peer]", `# ${p.name}${p.capMbps ? ` (cap ${p.capMbps} Mbps, not enforced by WireGuard)` : ""}`,
      `PublicKey = ${p.keys.publicKey}`, `AllowedIPs = ${p.ip}/32`, ""]),
  ].join("\n");
  const clientConfs = active.map(p => ({
    name: p.name, ip: p.ip, capMbps: p.capMbps,
    conf: [
      `# WICKED VPN home client — ${p.name}. Import into the WireGuard app (or scan the QR).`,
      "[Interface]", `PrivateKey = ${p.keys.privateKey}`, `Address = ${p.ip}/32`, `DNS = ${input.dns.trim()}`, "",
      "[Peer]", `PublicKey = ${server.publicKey}`, `Endpoint = ${host}:${input.port}`,
      "AllowedIPs = 0.0.0.0/0", "PersistentKeepalive = 25", "",
    ].join("\n"),
  }));
  return { serverConf, clientConfs };
}

export type HealthInput = { serviceUp: boolean; publicIpKnown: boolean; cgnatSuspected: boolean;
  portValid: boolean; activePeers: number; configsGenerated: boolean };
export function evaluateHealth(h: HealthInput): { label: string; ok: boolean; detail: string }[] {
  return [
    { label: "Wicked Core service", ok: h.serviceUp, detail: h.serviceUp ? "Responding" : "Unavailable — start/stop stays blocked" },
    { label: "Public IP / DDNS", ok: h.publicIpKnown && !h.cgnatSuspected,
      detail: h.cgnatSuspected ? "CGNAT suspected — home hosting will not work" : h.publicIpKnown ? "Known" : "Not checked yet" },
    { label: "UDP port", ok: h.portValid, detail: h.portValid ? "Valid — forward it on your router" : "Invalid port" },
    { label: "Peers", ok: h.activePeers > 0, detail: h.activePeers ? `${h.activePeers} active` : "No active peers" },
    { label: "Configs", ok: h.configsGenerated, detail: h.configsGenerated ? "Generated this session" : "Not generated yet" },
  ];
}
export function healthScore(checks: { ok: boolean }[]): number {
  return checks.length ? Math.round(100 * checks.filter(c => c.ok).length / checks.length) : 0;
}
