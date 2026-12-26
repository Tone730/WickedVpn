import { useEffect, useState } from "react";
import { ts, plainError } from "../lib/simpleconnect";
import { tunnelHealth } from "../lib/health";
import { IP_LOOKUP_ENDPOINTS, parseIpLookup, type IpInfo } from "../lib/ipmap";
import type { Lang } from "../lib/enhance2";
import { WICKED_BACKEND, validNewAccount, recoveryAction } from "../lib/round2";
import { loadConnectionOptions } from "../lib/connection-options";

// v0.7.0: main flow is ONE thing — CONNECT to the Wicked server,
// automatic. No config/home/Tor choices here; extra connections are
// extra features buried in Advanced. Account entered once, vaulted in
// the service, remembered forever after.
export function SimpleConnectPanel({ lang, onConnected, onDisconnected, connected, killOptIn, initialError }: {
  lang: Lang; onConnected: (kind: string) => void; onDisconnected?: () => void;
  connected?: boolean; killOptIn?: boolean; initialError?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState("");
  const [msg, setMsg] = useState(initialError || ""); // v0.8.0: exact error from the CONNECT attempt, shown in the sheet
  const [failed, setFailed] = useState(Boolean(initialError));
  const [accountSaved, setAccountSaved] = useState(false);
  const d = () => window.wickedDesktop as any;
  useEffect(() => { void (async () => {
    try { const r = await d()?.accountStatus?.();
      if (r?.detail === "saved") setAccountSaved(true); } catch { /* manual entry still works */ }
  })(); }, []);

  const lookupIp = async (): Promise<IpInfo | null> => {
    for (const ep of IP_LOOKUP_ENDPOINTS) {
      try {
        const r = await fetch(ep.url, { cache: "no-store",
          signal: AbortSignal.timeout(4000) });
        const info = parseIpLookup(await r.json(), ep.id);
        if (info) return info;
      } catch { /* next endpoint */ }
    }
    return null;
  };
  const checkIp = async (before: IpInfo | null) => {
    setStep(ts(lang, "stepIp"));
    let after: IpInfo | null = null;
    for (let i = 0; i < 5; i++) {
      after = await lookupIp();
      if (after && before && after.ip !== before.ip) break;
      if (i < 4) await new Promise(r => setTimeout(r, 2000));
    }
    if (!after) { setMsg(ts(lang, "ipUnknown")); return; }
    // v0.8.5: before-IP is only valid captured while DISCONNECTED. If it
    // equals the exit IP it was captured after connect (exit treated as
    // "real") — never overwrite the stored real IP with it, and never
    // show a false red error while Connected+Protected. Fall back to the
    // stored before-IP; equal/absent means move unproven, not failed.
    let storedBefore: IpInfo | null = null;
    try { storedBefore = JSON.parse(localStorage.getItem("wicked.ipBefore") || "null"); } catch { /* none */ }
    const validBefore = before && before.ip !== after.ip ? before
      : storedBefore && storedBefore.ip !== after.ip ? storedBefore : null;
    try { if (validBefore) localStorage.setItem("wicked.ipBefore", JSON.stringify(validBefore));
      localStorage.setItem("wicked.ipAfter", JSON.stringify(after));
      window.dispatchEvent(new CustomEvent("wicked-ip")); } catch { /* map just stays */ }
    const v = tunnelHealth({ beforeIp: validBefore?.ip ?? null, afterIp: after.ip, afterCountry: after.country });
    setFailed(false);
    setMsg(v.verdict === "protected" ? `${ts(lang, "ipMoved")} ${after.ip} (${after.city}, ${after.country})`
      : `${ts(lang, "ipExitOnly")} ${after.ip} (${after.city}, ${after.country}). ${ts(lang, "ipSame")}`);
  };

  const disconnect = async () => {
    setBusy(true); setMsg(""); setFailed(false);
    try {
      // Always-uninstall path: stops the tunnel service even after an
      // app/service restart. One tap, no reconnect afterwards.
      const r = await (d()?.disconnect?.() ?? d()?.simpleDisconnect?.());
      if (r && r.success === false) throw Object.assign(new Error(r.errorCode || "failed"), { code: r.errorCode });
      setMsg(ts(lang, "disconnectedMsg"));
      onDisconnected?.();
    } catch (e: any) {
      setMsg(plainError(e?.code, lang)); setFailed(true);
    } finally { setBusy(false); setStep(""); }
  };

  const wicked = async () => {
    if (connected) { await disconnect(); return; } // never re-provision over a live tunnel
    setBusy(true); setMsg(""); setFailed(false);
    try {
      if (!d()?.provisionConnect) throw Object.assign(new Error("bridge"), { code: "SERVICE_UNAVAILABLE" });
      const before = await lookupIp();
      setStep(ts(lang, "stepConnect"));
      let acct = ""; // no account input in main flow — auto-create silently
      // v0.8.5: re-check saved state at tap time. The mount-time check
      // races the button; creating on a stale false overwrote a saved
      // (possibly granted) account with a fresh 7-day trial.
      let savedNow = accountSaved;
      if (!savedNow) { try { const r = await d()?.accountStatus?.();
        savedNow = r?.detail === "saved"; if (savedNow) setAccountSaved(true); } catch { /* fall through to create */ } }
      if (!acct && !savedNow) {
        // First launch: auto-provision anonymous account, zero steps.
        setStep(lang === "es" ? "Creando tu cuenta…" : "Creating your account…");
        const cr = await fetch(`${WICKED_BACKEND}/account`, { method: "POST",
          headers: { "content-type": "application/json" }, body: JSON.stringify({ autoTrial: true }),
          signal: AbortSignal.timeout(30000) });
        const v = validNewAccount(await cr.json().catch(() => null));
        if (!cr.ok || !v.ok) throw Object.assign(new Error("create"), { code: "BACKEND_UNREACHABLE" });
        acct = v.number;
      }
      const r = await d().provisionConnect(acct, "", killOptIn === true, loadConnectionOptions());
      if (r && r.success === false) throw Object.assign(new Error(r.errorCode || "failed"),
        { code: r.errorCode, plain: r.detail ? `${plainError(r.errorCode, lang)} (${r.detail})` : undefined });
      setAccountSaved(true);
      onConnected("wireguard");
      await checkIp(before);
    } catch (e: any) {
      setMsg(`${e?.plain || plainError(e?.code, lang)} ${recoveryAction(e?.code, lang === "es")}`);
      setFailed(true);
    } finally { setBusy(false); setStep(""); }
  };

  return <div id="simple-connect-panel" className="free-connect" role="region" aria-label={ts(lang, "wicked")}>
    <b style={{ fontSize: 17 }}>{ts(lang, "wicked")}</b>
    <small>{ts(lang, "wickedBody")}</small>
    {step && <small role="status">⏳ {step}</small>}
    {msg && <div role="alert" style={{ border: `1px solid ${failed ? "#e5484d" : "#3fb950"}`, borderRadius: 8,
      padding: "10px 12px", fontSize: 15 }}>{msg}
      {failed && !connected && <button className="outline" style={{ marginLeft: 10 }} disabled={busy}
        onClick={() => void wicked()}>{ts(lang, "retry")}</button>}</div>}
    {accountSaved && !connected && <small>{ts(lang, "accountSaved")}</small>}
    <button className={connected ? "connectbtn disconnectbtn" : "connectbtn"} disabled={busy}
      onClick={() => void (connected ? disconnect() : wicked())}>
      {busy ? ts(lang, "working") : connected ? ts(lang, "disconnectBtn") : ts(lang, "wickedBtn")}</button>
  </div>;
}
