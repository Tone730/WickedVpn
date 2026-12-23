import { useEffect, useState } from "react";
import { ts, plainError } from "../lib/simpleconnect";
import { tunnelHealth } from "../lib/health";
import { IP_LOOKUP_ENDPOINTS, parseIpLookup, type IpInfo } from "../lib/ipmap";
import type { Lang } from "../lib/enhance2";
import { WICKED_BACKEND, validNewAccount, formatAccount, recoveryAction } from "../lib/round2";

// v0.7.0: main flow is ONE thing — CONNECT to the Wicked server,
// automatic. No config/home/Tor choices here; extra connections are
// extra features buried in Advanced. Account entered once, vaulted in
// the service, remembered forever after.
export function SimpleConnectPanel({ lang, onConnected, killOptIn }: {
  lang: Lang; onConnected: (kind: string) => void; killOptIn?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState("");
  const [msg, setMsg] = useState("");
  const [failed, setFailed] = useState(false);
  const [account, setAccount] = useState("");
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
    try { if (before) localStorage.setItem("wicked.ipBefore", JSON.stringify(before));
      localStorage.setItem("wicked.ipAfter", JSON.stringify(after));
      window.dispatchEvent(new CustomEvent("wicked-ip")); } catch { /* map just stays */ }
    const v = tunnelHealth({ beforeIp: before?.ip ?? null, afterIp: after.ip, afterCountry: after.country });
    setMsg(v.verdict === "protected" ? `${ts(lang, "ipMoved")} ${after.ip} (${after.city}, ${after.country})`
      : `${ts(lang, "ipSame")} ${after.ip} (${after.city}, ${after.country})`);
  };

  const createAccount = async () => {
    setBusy(true); setMsg(""); setFailed(false);
    try {
      const r = await fetch(`${WICKED_BACKEND}/account`, { method: "POST",
        headers: { "content-type": "application/json" }, body: JSON.stringify({ autoTrial: true }),
        signal: AbortSignal.timeout(10000) });
      const v = validNewAccount(await r.json().catch(() => null));
      if (!r.ok || !v.ok) throw Object.assign(new Error("create"), { code: "BACKEND_UNREACHABLE" });
      setAccount(v.number);
      setMsg(lang === "es"
        ? `Tu número de cuenta (guárdalo, se muestra una vez): ${formatAccount(v.number)} — prueba activa — toca CONECTAR.`
        : `Your account number (save it, shown once): ${formatAccount(v.number)} — trial active — tap CONNECT.`);
    } catch (e: any) { setMsg(recoveryAction(e?.code, lang === "es")); setFailed(true); }
    finally { setBusy(false); }
  };
  const wicked = async () => {
    setBusy(true); setMsg(""); setFailed(false);
    try {
      if (!d()?.provisionConnect) throw Object.assign(new Error("bridge"), { code: "SERVICE_UNAVAILABLE" });
      const before = await lookupIp();
      setStep(ts(lang, "stepConnect"));
      let acct = account.replace(/\D/g, "");
      if (!acct && !accountSaved) {
        // First launch: auto-provision anonymous account, zero steps.
        setStep(lang === "es" ? "Creando tu cuenta…" : "Creating your account…");
        const cr = await fetch(`${WICKED_BACKEND}/account`, { method: "POST",
          headers: { "content-type": "application/json" }, body: JSON.stringify({ autoTrial: true }),
          signal: AbortSignal.timeout(10000) });
        const v = validNewAccount(await cr.json().catch(() => null));
        if (!cr.ok || !v.ok) throw Object.assign(new Error("create"), { code: "BACKEND_UNREACHABLE" });
        acct = v.number;
        setMsg(lang === "es" ? `Cuenta creada: ${formatAccount(acct)} — guárdala.`
                             : `Account created: ${formatAccount(acct)} — save it.`);
      }
      const r = await d().provisionConnect(acct, "", killOptIn === true);
      if (r && r.success === false) throw Object.assign(new Error(r.errorCode || "failed"),
        { code: r.errorCode, plain: r.detail ? `${plainError(r.errorCode, lang)} (${r.detail})` : undefined });
      setAccount(""); setAccountSaved(true);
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
    {msg && <div role="alert" style={{ border: "1px solid #e5484d", borderRadius: 8,
      padding: "10px 12px", fontSize: 15 }}>{msg}
      {failed && <button className="outline" style={{ marginLeft: 10 }} disabled={busy}
        onClick={() => void wicked()}>{ts(lang, "retry")}</button>}</div>}
    {accountSaved
      ? <small>{ts(lang, "accountSaved")}</small>
      : <input value={account} onChange={e => setAccount(e.target.value)}
          placeholder={ts(lang, "accountPh")} inputMode="numeric" autoComplete="off"
          aria-label="Wicked account number" style={{ display: "block", marginTop: 8,
            padding: "10px 12px", fontSize: 16, width: "100%" }} />}
    {!accountSaved && <button className="outline" disabled={busy} onClick={() => void createAccount()}>
      {lang === "es" ? "Crear cuenta gratis (sin email)" : "Create free account (no email)"}</button>}
    <button className="connectbtn" disabled={busy} onClick={() => void wicked()}>
      {busy ? ts(lang, "working") : ts(lang, "wickedBtn")}</button>
  </div>;
}
