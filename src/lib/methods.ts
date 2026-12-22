// v0.2.9: multiple connection methods + client-side access-token gate.
// Honest status per method: only own/home WireGuard really tunnels today;
// the rest are validated config imports / preferences until their engines
// and real servers exist. Access enforcement is server-side (peer removal);
// this client check stops honest clients connecting without admin approval.
export interface ConnectionMethod {
  id: string; name: string; transport: string;
  status: "ready-own-server" | "config-import" | "preference-only";
  note: string;
}
export const CONNECTION_METHODS: ConnectionMethod[] = [
  { id:"wireguard", name:"WireGuard", transport:"UDP", status:"ready-own-server",
    note:"Fastest. Real tunnel to your own/home server today; Wicked locations when servers go live." },
  { id:"amneziawg", name:"AmneziaWG (obfuscated WireGuard)", transport:"UDP + junk packets", status:"config-import",
    note:"Beats DPI blocking. Bundled AmneziaWG connects in-app; ready only with a real handshake." },
  { id:"openvpn", name:"OpenVPN", transport:"UDP or TCP 443", status:"config-import",
    note:"Works on restrictive networks (TCP 443 looks like HTTPS). Slower than WireGuard. Bundled OpenVPN connects in-app." },
  { id:"shadowsocks", name:"Shadowsocks", transport:"TCP/UDP proxy", status:"config-import",
    note:"Lightweight proxy for censored networks. Per-app proxy, not a full-device tunnel." },
  { id:"wireguard-tcp", name:"WireGuard over TCP / WebSocket", transport:"TCP 443 obfuscation", status:"preference-only",
    note:"For UDP-blocked networks (hotels, school). Needs a wstunnel/udp2raw endpoint on the server." },
  { id:"quic", name:"QUIC / MASQUE transport", transport:"UDP 443, HTTP/3-style", status:"preference-only",
    note:"Mullvad-style QUIC obfuscation. Needs server support — preference recorded only." },
];
export const METHOD_NOTE = "WireGuard/OpenVPN/AmneziaWG/IKEv2/SSTP tunnel full-device with a server/config you own; Tor/Shadowsocks/Xray/Hysteria2 are local proxies. Nothing fakes a connection — see the methods matrix in Settings.";

// --- OpenVPN config import (validate, refuse script hooks, redact secrets) ---
export interface OpenVpnSummary { ok:boolean; error?:string; remote?:string; port?:number; proto?:string; hasCa:boolean; needsAuth:boolean }
export function parseOpenVpnConfig(text: string): OpenVpnSummary {
  const t = String(text ?? "");
  if (/^\s*(up|down|plugin|script-security|management)\b/m.test(t))
    return { ok:false, error:"Config contains script/plugin hooks — refused for safety.", hasCa:false, needsAuth:false };
  const remote = t.match(/^\s*remote\s+([a-zA-Z0-9.-]+)\s+(\d{1,5})/m);
  if (!remote) return { ok:false, error:"No 'remote host port' line found.", hasCa:false, needsAuth:false };
  const port = Number(remote[2]);
  if (port < 1 || port > 65535) return { ok:false, error:"Remote port invalid.", hasCa:false, needsAuth:false };
  const proto = (t.match(/^\s*proto\s+(udp|tcp)/m)?.[1] ?? "udp");
  const hasCa = /<ca>/.test(t) || /^\s*ca\s+\S+/m.test(t);
  if (!hasCa) return { ok:false, error:"No CA certificate (<ca> block or ca file) — server identity can't be verified.", hasCa, needsAuth:false };
  return { ok:true, remote:remote[1], port, proto, hasCa, needsAuth:/auth-user-pass/.test(t) };
}
// --- Shadowsocks ss:// URI (SIP002), password never echoed back ---
const SS_METHODS = ["aes-256-gcm","aes-128-gcm","chacha20-ietf-poly1305","2022-blake3-aes-256-gcm","2022-blake3-chacha20-poly1305"];
export interface ShadowsocksSummary { ok:boolean; error?:string; method?:string; host?:string; port?:number; name?:string }
export function parseShadowsocksUri(uri: string): ShadowsocksSummary {
  const m = String(uri ?? "").trim().match(/^ss:\/\/([^@]+)@([a-zA-Z0-9.-]+):(\d{1,5})(?:\/?#(.+))?$/);
  if (!m) return { ok:false, error:"Not a valid ss:// URI (expected ss://base64@host:port#name)." };
  let creds = "";
  try { creds = atob(m[1].replace(/-/g,"+").replace(/_/g,"/")); } catch { return { ok:false, error:"Credentials are not valid base64." }; }
  const sep = creds.indexOf(":");
  const method = sep > 0 ? creds.slice(0, sep) : "";
  if (!SS_METHODS.includes(method)) return { ok:false, error:`Unsupported/weak cipher '${method || "?"}' — use AEAD (aes-256-gcm / chacha20-ietf-poly1305).` };
  const port = Number(m[3]);
  if (port < 1 || port > 65535) return { ok:false, error:"Port invalid." };
  return { ok:true, method, host:m[2], port, name:m[4] ? decodeURIComponent(m[4]) : undefined };
}
// --- Access token client gate (Ed25519; backend re-checks + peer removal is real enforcement) ---
export interface AccessPayload { v:number; sub:string; plan:string; deviceId:string; epoch:number; iat:number; exp:number; jti:string }
export function parseAccessToken(token: string): AccessPayload | null {
  const parts = String(token ?? "").split(".");
  if (parts.length !== 3 || parts[0] !== "v1") return null;
  try {
    const json = atob(parts[1].replace(/-/g,"+").replace(/_/g,"/"));
    const p = JSON.parse(json);
    if (typeof p?.exp !== "number" || typeof p?.iat !== "number" || !p?.sub || !p?.plan) return null;
    return p as AccessPayload;
  } catch { return null; }
}
export const ACCESS_SKEW_MS = 60_000;
export function accessGate(token: string, deviceId: string, now = Date.now()):
  { ok:boolean; reason:string; payload:AccessPayload|null } {
  const p = parseAccessToken(token);
  if (!p) return { ok:false, reason:"No valid access token — sign in with your account number first.", payload:null };
  if (p.iat > now + ACCESS_SKEW_MS) return { ok:false, reason:"Token issued in the future — check your device clock.", payload:p };
  if (p.exp < now - ACCESS_SKEW_MS) return { ok:false, reason:"Access expired — sign in again (admin may have changed your access).", payload:p };
  if (deviceId && p.deviceId !== deviceId) return { ok:false, reason:"Token belongs to another device.", payload:p };
  if (p.plan === "none") return { ok:false, reason:"No active plan — ask admin for access.", payload:p };
  return { ok:true, reason:`Access OK (${p.plan}) until ${new Date(p.exp).toLocaleTimeString()}.`, payload:p };
}
export async function verifyAccessSignature(token: string, publicKeyB64: string): Promise<boolean> {
  // WebCrypto Ed25519 (Chromium/Electron). If unavailable, return false so
  // the caller falls back to the backend /account/access/verify check.
  try {
    const parts = String(token).split("."); if (parts.length !== 3) return false;
    const spki = Uint8Array.from(atob(publicKeyB64), c => c.charCodeAt(0));
    const key = await crypto.subtle.importKey("spki", spki, { name:"Ed25519" }, false, ["verify"]);
    const sig = Uint8Array.from(atob(parts[2].replace(/-/g,"+").replace(/_/g,"/")), c => c.charCodeAt(0));
    return await crypto.subtle.verify({ name:"Ed25519" }, key, sig,
      new TextEncoder().encode("wicked-access-v1." + parts[1]));
  } catch { return false; }
}
export const ACCESS_NOTE = "Admin approve/deny is enforced on the server: denying removes your WireGuard peer and kills old tokens, so a tampered app still can't tunnel. This panel is the honest-client gate.";
export const STRINGS6 = {
  en:{ methods:"Connection methods", access:"Account access (admin-approved)" },
  es:{ methods:"Métodos de conexión", access:"Acceso de cuenta (aprobado por admin)" },
} as const;
export function t6(lang:"en"|"es", key:keyof typeof STRINGS6.en){ return STRINGS6[lang][key] ?? STRINGS6.en[key]; }
