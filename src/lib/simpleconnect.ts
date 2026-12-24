// v0.5.9 SIMPLE CONNECT (John: "routed all of this through the automatic
// connect button so it can be easy for people to use").
// One big CONNECT button:
//  - saved tunnel exists  -> connect automatically + IP health check
//  - nothing saved        -> simple 3-choice sheet (home server / import
//                            config / Tor-WARP free). No Settings digging.
// Secrets never live in the UI: the service keeps the saved tunnel in a
// DPAPI vault; the UI only ever learns the kind, never the config/key.
export type SimpleAction = "disconnect" | "working" | "auto-connect" | "choose";
export function simpleConnectAction(input: {
  connected: boolean; transitioning: boolean; busy: boolean; hasSavedTunnel: boolean;
}): SimpleAction {
  if (input.busy || input.transitioning) return "working";
  if (input.connected) return "disconnect";
  return input.hasSavedTunnel ? "auto-connect" : "choose";
}
export const SIMPLE_CHOICES = ["wicked", "home", "import", "free"] as const;
export type SimpleChoice = typeof SIMPLE_CHOICES[number];

const STR = {
  en: {
    title: "Connect — pick one",
    wicked: "1. Wicked server — automatic (recommended)",
    wickedBody: "No config file, no account number to type. Wicked creates your tunnel on our server and connects automatically.",
    wickedBtn: "Connect automatically",
    disconnectBtn: "DISCONNECT",
    disconnectedMsg: "Disconnected. Your real IP is visible again — tap Connect automatically to reconnect.",
    ipExitOnly: "Connected — exit IP",
    accountPh: "1234 5678 9012 3456",
    accountSaved: "Account saved on this PC — just tap Connect automatically.",
    note: "No setup yet. Pick one and Wicked does the rest. Next time, CONNECT just connects.",
    home: "2. Set up my home server",
    homeBody: "Free, no card. Your PC becomes the server. Windows will ask for admin permission (that's normal). Then Wicked connects by itself. One router step after: forward the port so phones/other places can use it.",
    homeWg: "WireGuard home server (recommended)",
    homeVh: "VpnHood home server (original engine)",
    consent: "I understand Windows will show an admin prompt, and there is no proven kill switch yet.",
    homeBtn: "Set up + connect",
    import: "3. Import a config file",
    importBody: "Pick a WireGuard/OpenVPN config file you already have (for example a free Proton download). Wicked connects and remembers it safely for next time.",
    importBtn: "Pick config file + connect",
    free: "4. Start Tor / WARP free",
    freeBody: "No account, no server. Tor is slow and browser-only (SOCKS5h 127.0.0.1:9050). WARP needs the official Cloudflare app installed. Neither is a full-device VPN.",
    torBtn: "Start Tor",
    warpBtn: "Connect WARP",
    working: "Working…",
    stepSetup: "Setting up… approve the Windows admin prompt if it appears.",
    stepConnect: "Connecting…",
    stepIp: "Checking your IP…",
    ipMoved: "Your IP moved — tunnel is really working.",
    ipSame: "Connected, but the IP check could not prove a move (before-IP was not captured while disconnected). Exit IP shown below — disconnect, check IP, reconnect to compare.",
    ipUnknown: "Could not check IP (lookup failed) — nothing faked. Check the map pin.",
    retry: "Try again",
    forget: "Forget saved tunnel",
    saved: "Saved tunnel ready — CONNECT connects automatically.",
    consentAuto: "I understand there is no proven kill switch yet (needed for VpnHood).",
    saveFailed: "Connected, but could not remember it for next time — you may need to import again.",
    stopSimple: "Connected (simple) — tap to stop.",
    errGeneric: "That did not work. Nothing is connected. Try again.",
    errAdmin: "Admin permission was refused or the setup was cancelled. Nothing changed. Try again and approve the Windows prompt.",
    errNoService: "Wicked service is not reachable. Install/open the current EXE, then retry.",
    errHandshake: "Server did not answer (handshake timeout, UDP 51820). Disconnect any other VPN, check internet, then retry. If it keeps failing, the server cloud firewall is likely blocking UDP 51820 (IONOS allows only TCP 22/80/443/8443/8447 by default — add a UDP 51820 inbound rule in the panel).",
    errConfig: "That config file is not valid. Pick a fresh WireGuard/OpenVPN config and retry.",
    routerNote: "Router step (1 minute, for using it away from home): forward UDP 51820 (WireGuard) or 443 TCP+UDP (VpnHood) to this PC. If your router WAN IP differs from your public IP, your ISP uses CGNAT and home hosting will not work from outside.",
  },
  es: {
    title: "Conectar — elige uno",
    wicked: "1. Servidor Wicked — automático (recomendado)",
    wickedBody: "Sin archivo, sin número de cuenta que escribir. Wicked crea tu túnel en nuestro servidor y conecta automáticamente.",
    wickedBtn: "Conectar automáticamente",
    disconnectBtn: "DESCONECTAR",
    disconnectedMsg: "Desconectado. Tu IP real es visible otra vez — toca Conectar automáticamente para reconectar.",
    ipExitOnly: "Conectado — IP de salida",
    accountPh: "1234 5678 9012 3456",
    accountSaved: "Cuenta guardada en esta PC — solo toca Conectar automáticamente.",
    note: "Aún no hay configuración. Elige uno y Wicked hace el resto. La próxima vez, CONECTAR conecta solo.",
    home: "2. Crear mi servidor casero",
    homeBody: "Gratis, sin tarjeta. Tu PC se vuelve el servidor. Windows pedirá permiso de administrador (normal). Luego Wicked conecta solo. Después, un paso en el router: reenviar el puerto.",
    homeWg: "Servidor casero WireGuard (recomendado)",
    homeVh: "Servidor casero VpnHood (motor original)",
    consent: "Entiendo que Windows mostrará un aviso de administrador y que aún no hay kill switch probado.",
    homeBtn: "Crear + conectar",
    import: "3. Importar un archivo de configuración",
    importBody: "Elige un archivo WireGuard/OpenVPN que ya tengas (por ejemplo, Proton gratis). Wicked conecta y lo guarda seguro para la próxima vez.",
    importBtn: "Elegir archivo + conectar",
    free: "4. Iniciar Tor / WARP gratis",
    freeBody: "Sin cuenta, sin servidor. Tor es lento y solo para navegador (SOCKS5h 127.0.0.1:9050). WARP necesita la app oficial de Cloudflare. Ninguno es VPN de todo el dispositivo.",
    torBtn: "Iniciar Tor",
    warpBtn: "Conectar WARP",
    working: "Trabajando…",
    stepSetup: "Configurando… aprueba el aviso de administrador si aparece.",
    stepConnect: "Conectando…",
    stepIp: "Revisando tu IP…",
    ipMoved: "Tu IP cambió — el túnel funciona de verdad.",
    ipSame: "Conectado, pero la revisión no pudo probar el cambio (la IP previa no se capturó desconectado). IP de salida abajo — desconecta, revisa, reconecta para comparar.",
    ipUnknown: "No se pudo revisar la IP — nada fingido. Revisa el pin del mapa.",
    retry: "Intentar otra vez",
    forget: "Olvidar túnel guardado",
    saved: "Túnel guardado listo — CONECTAR conecta automáticamente.",
    consentAuto: "Entiendo que aún no hay kill switch probado (necesario para VpnHood).",
    saveFailed: "Conectado, pero no se pudo guardar para la próxima vez.",
    stopSimple: "Conectado (simple) — toca para detener.",
    errGeneric: "Eso no funcionó. Nada está conectado. Intenta otra vez.",
    errAdmin: "Permiso de administrador rechazado o configuración cancelada. Nada cambió. Intenta otra vez y aprueba el aviso.",
    errNoService: "El servicio Wicked no responde. Instala/abre el EXE actual y reintenta.",
    errHandshake: "El servidor no respondió (handshake, UDP 51820). Desconecta otro VPN, revisa internet y reintenta. Si sigue, el firewall de la nube probablemente bloquea UDP 51820 (IONOS solo permite TCP 22/80/443/8443/8447 por defecto — agrega una regla UDP 51820 en el panel).",
    errConfig: "Ese archivo no es válido. Elige una configuración nueva y reintenta.",
    routerNote: "Paso del router (1 minuto, para usarlo fuera de casa): reenvía UDP 51820 (WireGuard) o 443 TCP+UDP (VpnHood) a esta PC. Si la IP WAN del router difiere de tu IP pública, tu ISP usa CGNAT.",
  },
} as const;
export type SimpleKey = keyof typeof STR.en;
export const ts = (lang: string, k: SimpleKey): string =>
  (STR as any)[lang]?.[k] ?? STR.en[k];

/** Plain words for service error codes — never raw codes alone. */
export function plainError(code: string | undefined, lang: string): string {
  const c = (code ?? "").toUpperCase();
  if (c.includes("ADMIN") || c.includes("CANCEL") || c.includes("CONSENT")) return ts(lang, "errAdmin");
  if (c.includes("HANDSHAKE") || c.includes("TIMEOUT")) return ts(lang, "errHandshake");
  if (c.includes("CONFIG") || c.includes("INVALID")) return ts(lang, "errConfig");
  if (c.includes("SERVICE") || c.includes("UNAVAILABLE") || c.includes("NOT_BUNDLED") || c.includes("ENGINE_NOT_READY")) return ts(lang, "errNoService");
  if (c.includes("ACCOUNT") || c.includes("PLAN") || c.includes("BACKEND") || c.includes("RATE_LIMITED") || c.includes("PROVISION")) return ts(lang, "errGeneric");
  return ts(lang, "errGeneric");
}
