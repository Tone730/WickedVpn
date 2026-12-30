// v0.4.5: OpenVPN + AmneziaWG bundled engines, IKEv2/SSTP via Windows
// native RAS, and the honest gap list. Bundled engine != tunnel: every
// method needs a real server config/account John owns and a handshake /
// IP-pin check before anyone calls it connected. Nothing fakes success.
import { parseOpenVpnConfig } from "./methods.ts";
import { allowedIpsCoverage, allowedIpsFromConfig } from "./connection-options.ts";

export interface MethodPin {
  id: string; name: string; version: string; license: string;
  url: string; sha256: string; bundleFiles: string[]; note: string;
}
// Official MSIs downloaded + SHA-256 computed 2026-12-22; CI fails on mismatch.
export const METHOD_PINS: MethodPin[] = [
  { id: "openvpn", name: "OpenVPN (community)", version: "2.7.10-I001", license: "GPL-2.0",
    url: "https://swupdate.openvpn.org/community/releases/OpenVPN-2.7.10-I001-amd64.msi",
    sha256: "77b20c83628280422ca04d8979ff61e5871592283231b258eec63afd1e8f3bc3",
    bundleFiles: ["engines/openvpn/openvpn.exe"],
    note: "Extracted from the official MSI (not installed). Uses the bundled WinTun driver (--windows-driver wintun); TAP/DCO drivers are not installed, so configs needing them will fault honestly. Script/plugin hooks refused, --script-security 0 forced." },
  { id: "amneziawg", name: "AmneziaWG for Windows", version: "2.0.1", license: "MIT",
    url: "https://github.com/amnezia-vpn/amneziawg-windows-client/releases/download/2.0.1/amneziawg-amd64-2.0.1.msi",
    sha256: "a0fa81022a6e0204b67c92f0046aaebac923bf6ffc786f503c5acff483807b4a",
    bundleFiles: ["engines/amneziawg/amneziawg.exe", "engines/amneziawg/awg.exe"],
    note: "Obfuscated WireGuard for DPI-heavy networks. Needs an AmneziaWG server with matching Jc/Jmin/Jmax/S1/S2/H1-H4 params. MSI hash-pinned in CI (signature not required — upstream signing varies)." },
];
export const methodPinById = (id: string) => METHOD_PINS.find(m => m.id === id) ?? null;

// ---- OpenVPN connect gate (reuses the strict parser) ---------------------
export function checkOpenVpnConnect(text: string) {
  const t = String(text ?? "");
  if (t.length > 12000) return { ok: false, error: "Config over 12000 chars — inline-cert configs that big can't cross the service pipe yet. Trim comments/unused certs." };
  const s = parseOpenVpnConfig(t);
  if (!s.ok) return { ok: false, error: s.error };
  if (/^\s*windows-driver\s+(tap-windows6|ovpn-dco)/m.test(t))
    return { ok: false, error: "Config forces TAP/DCO driver, which Wicked does not install. Remove that line to use bundled WinTun." };
  return { ok: true, remote: s.remote, port: s.port, proto: s.proto, needsAuth: s.needsAuth,
    note: "Service forces --script-security 0 and windows-driver wintun. Connected only when OpenVPN logs Initialization Sequence Completed." };
}

// ---- AmneziaWG config validation (secrets never echoed) ------------------
export interface AwgSummary { ok: boolean; error?: string; endpoint?: string; params: Record<string, number>; fullTunnel: boolean }
const AWG_RANGES: Record<string, [number, number]> = {
  Jc: [1, 128], Jmin: [0, 1280], Jmax: [0, 1280], S1: [0, 1132], S2: [0, 1188],
  H1: [1, 4294967295], H2: [1, 4294967295], H3: [1, 4294967295], H4: [1, 4294967295],
};
export function parseAmneziaWgConfig(text: string): AwgSummary {
  const t = String(text ?? "");
  const fail = (error: string): AwgSummary => ({ ok: false, error, params: {}, fullTunnel: false });
  if (t.length > 8192) return fail("Config too large (max 8192 chars).");
  if (/^\s*(PreUp|PostUp|PreDown|PostDown)\s*=/m.test(t)) return fail("Script hooks (PreUp/PostUp/…) refused for safety.");
  if (!/\[Interface\]/.test(t) || !/\[Peer\]/.test(t)) return fail("Needs [Interface] and [Peer] sections.");
  if (!/^\s*PrivateKey\s*=\s*[A-Za-z0-9+/]{43}=/m.test(t)) return fail("Interface PrivateKey missing/invalid (never echoed back).");
  if (!/^\s*PublicKey\s*=\s*[A-Za-z0-9+/]{43}=/m.test(t)) return fail("Peer PublicKey missing/invalid.");
  const endpoint = t.match(/^\s*Endpoint\s*=\s*([a-zA-Z0-9.-]+|\[[0-9a-fA-F:]+\]):(\d{1,5})/m);
  if (!endpoint) return fail("Peer Endpoint host:port missing.");
  const params: Record<string, number> = {};
  for (const [key, [lo, hi]] of Object.entries(AWG_RANGES)) {
    const m = t.match(new RegExp(`^\\s*${key}\\s*=\\s*(\\d+)`, "m"));
    if (!m) continue;
    const v = Number(m[1]);
    if (!Number.isSafeInteger(v) || v < lo || v > hi) return fail(`${key}=${m[1]} out of range ${lo}-${hi}.`);
    params[key] = v;
  }
  if (params.Jmin !== undefined && params.Jmax !== undefined && params.Jmin > params.Jmax)
    return fail("Jmin must be <= Jmax.");
  const hs = ["H1", "H2", "H3", "H4"].filter(k => params[k] !== undefined).map(k => params[k]);
  if (new Set(hs).size !== hs.length) return fail("H1-H4 must all differ (they replace WireGuard message types).");
  const fullTunnel = allowedIpsCoverage(allowedIpsFromConfig(t)).fullTunnel;
  return { ok: true, endpoint: `${endpoint[1]}:${endpoint[2]}`, params, fullTunnel };
}

// ---- IKEv2 / SSTP via Windows native RAS ---------------------------------
export type NativeKind = "ikev2" | "sstp";
export const NATIVE_METHODS = [
  { id: "ikev2" as NativeKind, name: "IKEv2 (Windows native)", transport: "UDP 500/4500",
    note: "Built into Windows (Add-VpnConnection + rasdial), nothing to bundle. Needs a server with a cert Windows trusts + EAP login you own. Fast reconnect; blocked on some networks." },
  { id: "sstp" as NativeKind, name: "SSTP (Windows native)", transport: "TCP 443 (TLS)",
    note: "Built into Windows, rides HTTPS port 443 — good on restrictive networks, slower. Needs a server cert Windows trusts + username/password you own. Microsoft protocol, Windows-only." },
];
const HOST_RE = /^[a-zA-Z0-9]([a-zA-Z0-9.-]{0,251}[a-zA-Z0-9])?$/;
const USER_RE = /^[^\s'"`$;|&<>]{1,128}$/;
export function checkNativeConnect(kind: string, host: string, username: string, password: string) {
  if (kind !== "ikev2" && kind !== "sstp") return { ok: false, error: "Kind must be ikev2 or sstp." };
  if (!HOST_RE.test(host ?? "") || !host.includes(".")) return { ok: false, error: "Server must be a hostname like vpn.example.com (cert must match it)." };
  if (!USER_RE.test(username ?? "")) return { ok: false, error: "Username required, no spaces/quotes/shell characters." };
  if (!password || password.length > 256) return { ok: false, error: "Password required (max 256 chars). Sent only to the local service, never stored or logged." };
  return { ok: true, connectionName: kind === "ikev2" ? "WickedIKEv2" : "WickedSSTP",
    note: "Service creates the Windows VPN connection and dials it; connected only if Windows reports Connected. Verify with Check my IP." };
}
export function parseNativeResult(detail: string): { state: string; proven: boolean } {
  const s = (detail ?? "").trim().toLowerCase();
  if (["connected", "disconnected", "connecting", "faulted", "invalid"].includes(s))
    return { state: s, proven: s === "connected" };
  return { state: "unknown", proven: false };
}
export function parseMethodState(detail: string): { state: string; proven: boolean } {
  const s = (detail ?? "").trim().toLowerCase();
  if (["ready", "starting", "stopped", "faulted", "not-bundled", "invalid"].includes(s))
    return { state: s, proven: s === "ready" };
  return { state: "unknown", proven: false };
}

// ---- Honest gap list: what we still need ---------------------------------
export const GAP_LIST = [
  { id: "exe-proof", area: "Proof", need: "Install current EXE on John's PC: UI renders, logo shows, tunnel connects, IP pin moves", owner: "John (one install)", blocks: "Everything — post-black-screen versions unproven on his machine" },
  { id: "workflow-paste", area: "Build", need: "Re-paste ci/windows-build.yml over .github/workflows/windows-build.yml so Tor/engines/OpenVPN/AmneziaWG actually bundle", owner: "John (paste whole file)", blocks: "Bundled engines in the EXE" },
  { id: "first-server", area: "Network", need: "First real server: home PC port-forward (free, residential) or ~$5/mo VPS with anti-DDoS, added in Admin", owner: "John + Muse", blocks: "Wicked locations, assigned-server connect, selling" },
  { id: "backend-live", area: "Backend", need: "Deploy backend with ADMIN_TOKEN + DATA_FILE + ACCESS_PRIVATE_KEY_B64 (+ domain/TLS)", owner: "John (secrets) + Muse", blocks: "Admin panel live, grants/alerts, account sign-in" },
  { id: "kill-switch", area: "Security", need: "Kill switch proven on Windows (WFP proof harness PASS), then ungate", owner: "John's PC test", blocks: "Mullvad-level leak protection claim" },
  { id: "benchmark", area: "Proof", need: "Benchmark vs Mullvad passes (speed/locations/leak/reconnect) before cancelling $5/mo", owner: "John + Muse", blocks: "Cancelling Mullvad" },
  { id: "payments", area: "Money", need: "Stripe/PayPal accounts + checkout links + webhook secrets; test purchase", owner: "John", blocks: "Charging anyone" },
  { id: "legal", area: "Legal", need: "Lawyer review of privacy/terms; operator identity + governing law filled", owner: "John + lawyer", blocks: "Paid launch" },
  { id: "signing", area: "Build", need: "Code-signing certificate (SmartScreen warns until then)", owner: "John (paid cert)", blocks: "Smooth installs / trust" },
  { id: "audit", area: "Security", need: "Independent audit before no-logs claims are marketed as proven", owner: "Funded by sales", blocks: "Marketing claims" },
  { id: "mobile", area: "Growth", need: "Android/iOS apps + browser extension", owner: "Funded by sales", blocks: "Mobile users" },
] as const;

const L13 = {
  en: { title: "More methods: OpenVPN, AmneziaWG, IKEv2, SSTP", gaps: "What we still need (gap list)",
    honest: "Bundled engine ≠ tunnel: each needs a server/config you own + handshake/IP check. Passwords go only to the local service, never stored." },
  es: { title: "Más métodos: OpenVPN, AmneziaWG, IKEv2, SSTP", gaps: "Lo que aún falta (lista de brechas)",
    honest: "Motor incluido ≠ túnel: cada uno necesita servidor/config tuyo + handshake e IP. Contraseñas solo al servicio local, nunca se guardan." },
} as const;
export type Lang13 = keyof typeof L13;
export const t13 = (lang: Lang13, key: keyof typeof L13.en) => L13[lang][key];
