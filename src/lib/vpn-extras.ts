// Pure logic for leak/speed checks, favorites/recents, auto-connect rules,
// redacted diagnostics and signed server-directory updates.
//
// Honesty contract: browser-side leak checks are INDICATIVE ONLY. Nothing in
// here ever returns a definitive "pass" — a browser cannot see the system
// resolver, the routing table, or other apps' traffic. Every automation
// toggle defaults OFF.
import { validateDirectory, type VpnLocation } from "./vpn-core.ts";

// ---------------------------------------------------------------- leak checks
export type LeakStatus = "not-run" | "indicative-ok" | "indicative-leak" | "inconclusive" | "unavailable";
export interface LeakResult { check: "dns" | "ipv6" | "webrtc"; status: LeakStatus; detail: string; observed: string[] }

const IPV4 = /^(?:\d{1,3}\.){3}\d{1,3}$/;
export function isIpv4(v: string): boolean {
  return IPV4.test(v) && v.split(".").every(p => Number(p) <= 255);
}
export function isIpv6(v: string): boolean {
  if (!v.includes(":")) return false;
  const addr = v.replace(/%.*$/, ""); // strip zone id
  if (!/^[0-9a-fA-F:]+$/.test(addr) || (addr.match(/::/g) ?? []).length > 1) return false;
  const groups = addr.split(":");
  if (!groups.every(g => g === "" || /^[0-9a-fA-F]{1,4}$/.test(g))) return false;
  // Without "::" compression an IPv6 address has exactly 8 groups — this
  // keeps times like "00:00:00" from being mistaken for addresses.
  return addr.includes("::") ? groups.length <= 8 : groups.length === 8;
}
export function isPrivateIp(ip: string): boolean {
  if (isIpv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    return a === 10 || a === 127 || (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) || (a === 169 && b === 254) || a === 0;
  }
  const v = ip.toLowerCase();
  return v === "::1" || v.startsWith("fe8") || v.startsWith("fe9") || v.startsWith("fea") ||
    v.startsWith("feb") || v.startsWith("fc") || v.startsWith("fd");
}

/** DNS: a browser cannot observe the system resolver. Only classify when the
 *  user supplied a leak-test endpoint that reported resolver IPs AND told us
 *  which resolvers are expected (the tunnel's). Anything else is inconclusive. */
export function classifyDnsLeak(observedResolvers: string[], expectedResolvers: string[]): LeakResult {
  const observed = observedResolvers.filter(r => isIpv4(r) || isIpv6(r));
  const expected = new Set(expectedResolvers.map(r => r.trim().toLowerCase()).filter(Boolean));
  if (!observed.length)
    return { check: "dns", status: "inconclusive", observed: [],
      detail: "No resolver was observed. A browser cannot see your system DNS resolver, so this proves nothing either way." };
  if (!expected.size)
    return { check: "dns", status: "inconclusive", observed,
      detail: "Resolvers were observed, but you did not say which resolver the tunnel should use, so they cannot be judged." };
  const foreign = observed.filter(r => !expected.has(r.toLowerCase()));
  return foreign.length
    ? { check: "dns", status: "indicative-leak", observed,
        detail: "A resolver other than the expected tunnel resolver answered — indicative of a DNS leak. Confirm with a system-level test." }
    : { check: "dns", status: "indicative-ok", observed,
        detail: "Only the expected resolver was observed in this browser check. Indicative only — not proof the whole system is leak-free." };
}

/** IPv6: an echo endpoint returning an IPv6 address while the tunnel is
 *  IPv4-only is indicative of a leak. An IPv4 answer proves nothing about IPv6. */
export function classifyIpv6(observedIp: string | null, tunnelSupportsIpv6: boolean): LeakResult {
  if (!observedIp || (!isIpv4(observedIp) && !isIpv6(observedIp)))
    return { check: "ipv6", status: "inconclusive", observed: [],
      detail: "No address was observed. The browser alone cannot tell whether IPv6 bypasses the tunnel." };
  if (isIpv6(observedIp) && !tunnelSupportsIpv6)
    return { check: "ipv6", status: "indicative-leak", observed: [observedIp],
      detail: "An IPv6 address answered while the tunnel is not carrying IPv6 — indicative of an IPv6 leak." };
  if (isIpv6(observedIp))
    return { check: "ipv6", status: "indicative-ok", observed: [observedIp],
      detail: "IPv6 answered and the tunnel is expected to carry IPv6. Indicative only; the address was not verified as the tunnel's." };
  return { check: "ipv6", status: "inconclusive", observed: [observedIp],
    detail: "Only an IPv4 address answered. That does not prove IPv6 is blocked or tunneled." };
}

export interface IceCandidateInfo { type: string; address: string; protocol: string }
/** Parse one ICE candidate line ("candidate:..." or the bare attribute value). */
export function parseIceCandidate(raw: string): IceCandidateInfo | null {
  const parts = raw.replace(/^a=/, "").trim().split(/\s+/);
  // candidate:<foundation> <component> <protocol> <priority> <address> <port> typ <type> ...
  if (!parts[0]?.startsWith("candidate:") || parts.length < 8) return null;
  const typIdx = parts.indexOf("typ");
  if (typIdx < 0 || !parts[typIdx + 1]) return null;
  return { protocol: parts[2] ?? "", address: parts[4] ?? "", type: parts[typIdx + 1] };
}

/** WebRTC: server-reflexive/relay candidates reveal a public address. If that
 *  address is not the tunnel exit you named, it is indicative of a leak.
 *  Host candidates (incl. mDNS .local names) only show local addresses. */
export function classifyWebRtc(candidates: IceCandidateInfo[], expectedExitIps: string[]): LeakResult {
  const publicAddrs = [...new Set(candidates
    .filter(c => (c.type === "srflx" || c.type === "relay" || c.type === "prflx"))
    .map(c => c.address).filter(a => (isIpv4(a) || isIpv6(a)) && !isPrivateIp(a)))];
  const hostAddrs = [...new Set(candidates.filter(c => c.type === "host").map(c => c.address))];
  const observed = [...publicAddrs, ...hostAddrs];
  if (!candidates.length)
    return { check: "webrtc", status: "unavailable", observed: [],
      detail: "No ICE candidates were gathered (WebRTC may be disabled or blocked). Nothing was proven." };
  if (!publicAddrs.length)
    return { check: "webrtc", status: "inconclusive", observed,
      detail: "Only local (host) candidates were seen — no public address was revealed to this check, but without a STUN server this cannot rule out a WebRTC leak." };
  const expected = new Set(expectedExitIps.map(r => r.trim().toLowerCase()).filter(Boolean));
  if (!expected.size)
    return { check: "webrtc", status: "inconclusive", observed,
      detail: "WebRTC revealed a public address, but you did not name the tunnel exit address, so it cannot be judged." };
  const foreign = publicAddrs.filter(a => !expected.has(a.toLowerCase()));
  return foreign.length
    ? { check: "webrtc", status: "indicative-leak", observed,
        detail: "WebRTC revealed a public address that is not the tunnel exit you named — indicative of a WebRTC leak." }
    : { check: "webrtc", status: "indicative-ok", observed,
        detail: "WebRTC revealed only the tunnel exit address you named. Indicative only — other apps are not covered." };
}

// ---------------------------------------------------------------- speed test
/** Download throughput from bytes actually received. Null when not measurable. */
export function computeDownloadMbps(bytes: number, elapsedMs: number): number | null {
  if (!Number.isFinite(bytes) || !Number.isFinite(elapsedMs) || bytes <= 0 || elapsedMs <= 0) return null;
  return Math.round(((bytes * 8) / (elapsedMs / 1000) / 1_000_000) * 10) / 10;
}
/** A speed endpoint must be user-specified, https (http only for localhost),
 *  and carry no embedded credentials. There is no built-in speed server. */
export function validateSpeedEndpoint(raw: string): { ok: boolean; url: string; error: string } {
  const value = raw.trim();
  if (!value) return { ok: false, url: "", error: "No endpoint specified — download test not run. Wicked has no hidden speed server." };
  let u: URL;
  try { u = new URL(value); } catch { return { ok: false, url: "", error: "That is not a valid URL." }; }
  if (u.username || u.password) return { ok: false, url: "", error: "URLs with embedded credentials are refused." };
  const local = u.hostname === "localhost" || u.hostname === "127.0.0.1" || u.hostname === "[::1]";
  if (u.protocol !== "https:" && !(u.protocol === "http:" && local))
    return { ok: false, url: "", error: "Endpoint must be https (http is allowed only for localhost)." };
  return { ok: true, url: u.href, error: "" };
}
export function summarizeLatency(samplesMs: number[]): { count: number; min: number; median: number; max: number } | null {
  const s = samplesMs.filter(n => Number.isFinite(n) && n >= 0).slice().sort((a, b) => a - b);
  if (!s.length) return null;
  return { count: s.length, min: s[0], max: s[s.length - 1],
    median: s.length % 2 ? s[(s.length - 1) / 2] : Math.round((s[s.length / 2 - 1] + s[s.length / 2]) / 2) };
}

// ------------------------------------------------------- favorites / recents
const ID_RE = /^[a-zA-Z0-9._-]{1,80}$/;
export function sanitizeIdList(raw: unknown, cap = 50): string[] {
  if (!Array.isArray(raw)) return [];
  return [...new Set(raw.filter((v): v is string => typeof v === "string" && ID_RE.test(v)))].slice(0, cap);
}
export function toggleFavorite(favorites: string[], id: string): string[] {
  if (!ID_RE.test(id)) return sanitizeIdList(favorites);
  const list = sanitizeIdList(favorites);
  return list.includes(id) ? list.filter(f => f !== id) : [id, ...list].slice(0, 50);
}
export function pushRecent(recents: string[], id: string, cap = 8): string[] {
  if (!ID_RE.test(id)) return sanitizeIdList(recents, cap);
  return [id, ...sanitizeIdList(recents, cap).filter(r => r !== id)].slice(0, cap);
}

// ------------------------------------------------- auto-connect / tray rules
// Every automation toggle OFF by default (John's rule). Turning one on is an
// explicit user choice; nothing here runs on its own.
export interface AutomationRules {
  autoConnectOnLaunch: boolean;
  autoConnectOnUntrustedWifi: boolean;
  trustedSsids: string[];
  trayEnabled: boolean;
  notificationsEnabled: boolean;
}
export const DEFAULT_AUTOMATION_RULES: AutomationRules = {
  autoConnectOnLaunch: false, autoConnectOnUntrustedWifi: false,
  trustedSsids: [], trayEnabled: false, notificationsEnabled: false,
};
export function mergeAutomationRules(raw: unknown): AutomationRules {
  const r = (raw && typeof raw === "object") ? raw as Record<string, unknown> : {};
  const bool = (k: keyof AutomationRules) => typeof r[k] === "boolean" ? r[k] as boolean : false;
  return {
    autoConnectOnLaunch: bool("autoConnectOnLaunch"),
    autoConnectOnUntrustedWifi: bool("autoConnectOnUntrustedWifi"),
    trustedSsids: Array.isArray(r.trustedSsids)
      ? [...new Set(r.trustedSsids.filter((v): v is string => typeof v === "string")
          .map(v => v.trim().slice(0, 64)).filter(Boolean))].slice(0, 32)
      : [],
    trayEnabled: bool("trayEnabled"),
    notificationsEnabled: bool("notificationsEnabled"),
  };
}
/** Unknown SSID => NOT untrusted-by-proof: we never auto-connect on a guess.
 *  (The browser/Electron shell cannot read the SSID today; the UI labels the
 *  Wi-Fi rule as awaiting OS integration and lets the user test a name.) */
export function isUntrustedWifi(rules: AutomationRules, ssid: string | null | undefined): boolean {
  if (!ssid || !ssid.trim()) return false;
  return !rules.trustedSsids.some(t => t.toLowerCase() === ssid.trim().toLowerCase());
}
export function shouldAutoConnect(
  rules: AutomationRules,
  event: { kind: "launch" } | { kind: "wifi"; ssid: string | null },
): { connect: boolean; reason: string } {
  if (event.kind === "launch")
    return rules.autoConnectOnLaunch
      ? { connect: true, reason: "Auto-connect on launch is ON." }
      : { connect: false, reason: "Auto-connect on launch is OFF (default)." };
  if (!rules.autoConnectOnUntrustedWifi)
    return { connect: false, reason: "Auto-connect on untrusted Wi-Fi is OFF (default)." };
  if (!event.ssid || !event.ssid.trim())
    return { connect: false, reason: "Current Wi-Fi name is unknown, so nothing was assumed." };
  return isUntrustedWifi(rules, event.ssid)
    ? { connect: true, reason: `"${event.ssid.trim()}" is not in your trusted Wi-Fi list.` }
    : { connect: false, reason: `"${event.ssid.trim()}" is a trusted Wi-Fi network.` };
}

// ------------------------------------------------------- redacted diagnostics
const SECRET_KEY = /(private|preshared|password|passwd|secret|token|account|api[_-]?key|access[_-]?key|credential|authorization|cookie)/i;
export function redactText(text: string): string {
  return text
    .replace(/[A-Za-z0-9+/]{43}=/g, "[key-redacted]")                 // WireGuard-style keys
    .replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, "[ip-redacted]")          // IPv4
    .replace(/\b[0-9a-fA-F]{0,4}(?::[0-9a-fA-F]{0,4}){2,7}\b/g, m => isIpv6(m) ? "[ip-redacted]" : m)
    .replace(/\b\d{4}(?:[ -]?\d{4}){3}\b/g, "[account-redacted]")     // 16-digit account numbers
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[email-redacted]");
}
/** Deep-redact anything diagnostics-shaped: secret-named keys are dropped
 *  entirely; IPs / account numbers / keys / emails inside strings are masked. */
export function redactValue(value: unknown, depth = 0): unknown {
  if (depth > 6) return "[truncated]";
  if (typeof value === "string") return redactText(value);
  if (typeof value === "number" || typeof value === "boolean" || value === null) return value;
  if (Array.isArray(value)) return value.slice(0, 100).map(v => redactValue(v, depth + 1));
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SECRET_KEY.test(k)) continue; // dropped, not masked — no hint of shape
      out[k] = redactValue(v, depth + 1);
    }
    return out;
  }
  return undefined;
}
export interface DiagnosticsInput {
  appVersion: string; phase: string; selectedLocationId: string | null;
  vpnSettings: unknown; automation: AutomationRules;
  favoritesCount: number; recentsCount: number; directoryCount: number;
  leakResults: LeakResult[]; userAgent: string;
}
/** Build the export object. Contains no keys, no IPs, no account number —
 *  observed leak-check addresses are reduced to counts, never copied. */
export function buildDiagnostics(input: DiagnosticsInput, now: Date = new Date()): Record<string, unknown> {
  return redactValue({
    kind: "wicked-vpn-diagnostics", version: 1, generatedAt: now.toISOString(),
    appVersion: input.appVersion, phase: input.phase,
    selectedLocationId: input.selectedLocationId,
    vpnSettings: input.vpnSettings, automation: input.automation,
    counts: { favorites: input.favoritesCount, recents: input.recentsCount, directory: input.directoryCount },
    leakChecks: input.leakResults.map(r => ({ check: r.check, status: r.status, observedCount: r.observed.length })),
    userAgent: input.userAgent,
    note: "Redacted locally before export: no keys, IP addresses, account numbers or emails.",
  }) as Record<string, unknown>;
}

// ------------------------------------------- signed server-directory updates
// Envelope: { "payload": "<exact JSON string that was signed>",
//             "signature": "<base64 Ed25519 signature over the payload bytes>",
//             "keyId": "<optional label>" }
// The payload string is signed verbatim — no canonicalization guessing.
// Unsigned or badly-signed updates are REJECTED; the current directory stays.
export interface SignedDirectoryEnvelope { payload: string; signature: string; keyId: string }
/** Pinned trust anchor. Null until Wicked publishes a directory signing key:
 *  with no pinned key, updates are refused rather than trusting a pasted key. */
export const PINNED_DIRECTORY_PUBLIC_KEY_B64: string | null = null;

export function parseSignedEnvelope(raw: unknown): { ok: boolean; error: string; envelope: SignedDirectoryEnvelope | null } {
  let obj: unknown = raw;
  if (typeof raw === "string") { try { obj = JSON.parse(raw); } catch { return { ok: false, error: "Update is not valid JSON.", envelope: null }; } }
  if (!obj || typeof obj !== "object") return { ok: false, error: "Update envelope must be a JSON object.", envelope: null };
  const e = obj as Record<string, unknown>;
  if (typeof e.payload !== "string" || !e.payload)
    return { ok: false, error: "Update has no payload — rejected.", envelope: null };
  if (typeof e.signature !== "string" || !e.signature.trim())
    return { ok: false, error: "Update is unsigned — rejected. Only Ed25519-signed directories are accepted.", envelope: null };
  return { ok: true, error: "", envelope: {
    payload: e.payload, signature: e.signature.trim(),
    keyId: typeof e.keyId === "string" ? e.keyId.slice(0, 64) : "" } };
}
function base64ToBytes(b64: string): Uint8Array | null {
  try {
    const clean = b64.replace(/\s/g, "");
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(clean)) return null;
    const bin = typeof atob === "function" ? atob(clean)
      : Buffer.from(clean, "base64").toString("binary");
    return Uint8Array.from(bin, c => c.charCodeAt(0));
  } catch { return null; }
}
export async function verifySignedDirectory(
  raw: unknown,
  publicKeyB64: string | null,
  subtle: SubtleCrypto | undefined = globalThis.crypto?.subtle,
): Promise<{ ok: boolean; error: string; locations: VpnLocation[] }> {
  const parsed = parseSignedEnvelope(raw);
  if (!parsed.ok || !parsed.envelope) return { ok: false, error: parsed.error, locations: [] };
  if (!publicKeyB64)
    return { ok: false, error: "No pinned directory signing key yet — update refused rather than trusting an unverified key.", locations: [] };
  if (!subtle) return { ok: false, error: "WebCrypto is unavailable in this environment — update refused.", locations: [] };
  const keyBytes = base64ToBytes(publicKeyB64);
  const sigBytes = base64ToBytes(parsed.envelope.signature);
  if (!keyBytes || keyBytes.length !== 32)
    return { ok: false, error: "Pinned public key is not a 32-byte Ed25519 key — update refused.", locations: [] };
  if (!sigBytes || sigBytes.length !== 64)
    return { ok: false, error: "Signature is not a 64-byte Ed25519 signature — rejected.", locations: [] };
  let verified = false;
  try {
    const key = await subtle.importKey("raw", keyBytes as BufferSource, { name: "Ed25519" }, false, ["verify"]);
    verified = await subtle.verify({ name: "Ed25519" }, key, sigBytes as BufferSource,
      new TextEncoder().encode(parsed.envelope.payload) as BufferSource);
  } catch { return { ok: false, error: "Signature verification failed to run — update rejected.", locations: [] }; }
  if (!verified) return { ok: false, error: "Signature does not match the payload — update rejected, directory unchanged.", locations: [] };
  let payloadJson: unknown;
  try { payloadJson = JSON.parse(parsed.envelope.payload); }
  catch { return { ok: false, error: "Signed payload is not valid JSON — rejected.", locations: [] }; }
  const entries = Array.isArray(payloadJson) ? payloadJson
    : (payloadJson as Record<string, unknown>)?.locations;
  const dir = validateDirectory(entries);
  if (!dir.ok) return { ok: false, error: "Signed directory failed validation: " + dir.errors.join(" "), locations: [] };
  return { ok: true, error: "", locations: dir.locations };
}
