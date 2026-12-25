// v0.8.6 real-IP privacy: the user's real (before) IP and its location
// are hidden by default everywhere in the UI so screenshots/photos of
// the app never expose them. Click to reveal, click again (or wait) to
// re-hide. The exit IP (the Wicked server) may stay visible — hiding
// the real one is the point.
export const REVEAL_MS = 15000;

/** Mask an IP for display: IPv4 keeps first + last octet
 *  (72.•••.•••.3), IPv6 keeps only a hint. Never returns the full IP. */
export function maskIp(ip: string | null | undefined): string {
  const v = String(ip ?? "").trim();
  if (!v) return "•••";
  const v4 = v.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (v4) return `${v4[1]}.•••.•••.${v4[4]}`;
  if (v.includes(":")) {
    const head = v.split(":").filter(Boolean)[0] ?? "";
    return head ? `${head}:•••:•••` : "•••";
  }
  return "•••";
}

/** True when a displayed "after/exit" value is actually the real IP
 *  (checked while disconnected, or equal to the stored real IP) and
 *  must therefore be masked like the real one. */
export function exitIsRealIp(o: { connected: boolean; exitIp?: string | null; realIp?: string | null }): boolean {
  if (!o.exitIp) return false;
  if (!o.connected) return true;
  return Boolean(o.realIp) && o.exitIp === o.realIp;
}

/** Strip every IPv4/IPv6-looking token from free text (diagnostics,
 *  messages) so a real IP can never ride along in a copied string. */
export function redactIpsInText(text: string): string {
  return String(text ?? "")
    .replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, "[ip-hidden]")
    .replace(/\b[0-9a-fA-F]{0,4}(?::[0-9a-fA-F]{0,4}){2,7}\b/g,
      m => (m.includes("::") || (m.match(/:/g) ?? []).length >= 4 ? "[ip-hidden]" : m));
}

/** Auto-connect on app start decision (v0.8.6): explicit toggle OFF by
 *  default, once per launch, manual DISCONNECT suppresses it for the
 *  session, and it only ever uses the main Wicked server automatic
 *  path — which needs the saved account from one manual CONNECT.
 *  Without it we say so plainly instead of opening a sheet/config ask
 *  at startup or connecting some other saved tunnel. */
export function autoConnectPlan(o: {
  enabled: boolean; phase: string; accountSaved: boolean;
  tried: boolean; manualStop: boolean;
}): { action: "connect" | "wait" | "skip"; reason: string } {
  if (!o.enabled) return { action: "skip", reason: "Auto-connect is OFF (default)." };
  if (o.manualStop) return { action: "skip", reason: "Manual DISCONNECT this session — auto-connect stays off until next launch." };
  if (o.tried) return { action: "skip", reason: "Auto-connect already tried once this launch — no retry loop." };
  if (o.phase !== "disconnected") return { action: "wait", reason: "Waiting for a settled disconnected state." };
  if (!o.accountSaved) return { action: "skip", reason: "Auto-connect needs one manual CONNECT first so your Wicked account is saved on this PC. Nothing was opened or asked." };
  return { action: "connect", reason: "Auto-connect ON — connecting to your Wicked server once." };
}

/** Reconnect when the network returns: only if the reconnect toggle is
 *  ON, we were connected (or faulted) before the drop, and the user did
 *  not manually disconnect. Once per network-return event. */
export function networkReturnPlan(o: {
  reconnectEnabled: boolean; phase: string; manualStop: boolean; wasConnected: boolean;
}): boolean {
  return o.reconnectEnabled === true && !o.manualStop && o.wasConnected &&
    (o.phase === "faulted" || o.phase === "disconnected");
}

export function formatSessionTime(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds || 0));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  const mm = h > 0 ? String(m).padStart(2, "0") : String(m);
  return `${h > 0 ? h + ":" : ""}${mm}:${String(sec).padStart(2, "0")}`;
}
