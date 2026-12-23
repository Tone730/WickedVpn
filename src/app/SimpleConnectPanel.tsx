import { useEffect, useRef, useState } from "react";
import { ts, plainError } from "../lib/simpleconnect";
import { validateImport } from "../lib/freetunnels";
import { tunnelHealth } from "../lib/health";
import { IP_LOOKUP_ENDPOINTS, parseIpLookup, type IpInfo } from "../lib/ipmap";
import type { Lang } from "../lib/enhance2";

// v0.5.9: the ONLY path a normal user needs. Big CONNECT -> this 3-choice
// sheet when nothing is saved; every choice finishes by connecting itself
// and checking whether the IP actually moved. Plain words, retry on error.
export function SimpleConnectPanel({ lang, onConnected }: {
  lang: Lang; onConnected: (kind: string) => void;
}) {
  const [busy, setBusy] = useState("");
  const [step, setStep] = useState("");
  const [msg, setMsg] = useState("");
  const [failed, setFailed] = useState<(() => void) | null>(null);
  const [homeKind, setHomeKind] = useState<"wireguard" | "vpnhood">("wireguard");
  const [consent, setConsent] = useState(false);
  const [account, setAccount] = useState("");
  const [accountSaved, setAccountSaved] = useState(false);
  useEffect(() => { void (async () => {
    try { const r = await d()?.accountStatus?.();
      if (r?.detail === "saved") setAccountSaved(true); } catch { /* manual entry still works */ }
  })(); }, []);
  const fileRef = useRef<HTMLInputElement>(null);
  const d = () => window.wickedDesktop as any;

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
    for (let i = 0; i < 5; i++) { // tunnel may need a few seconds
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
  const run = async (id: string, fn: () => Promise<void>) => {
    setBusy(id); setMsg(""); setFailed(null);
    try { await fn(); }
    catch (e: any) {
      setMsg(e?.plain || plainError(e?.code, lang));
      setFailed(() => () => void run(id, fn));
    } finally { setBusy(""); setStep(""); }
  };
  const must = (r: any) => {
    if (r && r.success === false) throw Object.assign(new Error(r.errorCode || "failed"),
      { code: r.errorCode, plain: r.detail ? `${plainError(r.errorCode, lang)} (${r.detail})` : undefined });
    return r;
  };
  const save = async (kind: string, config: string) => {
    try {
      const r = await d()?.simpleSave?.(kind, config);
      if (!r || r.success === false) setMsg(m => `${m} ${ts(lang, "saveFailed")}`.trim());
    } catch { setMsg(m => `${m} ${ts(lang, "saveFailed")}`.trim()); }
  };
  const needBridge = () => {
    if (!d()?.simpleSave) throw Object.assign(new Error("bridge"), { code: "SERVICE_UNAVAILABLE" });
  };

  const wicked = () => run("wicked", async () => {
    if (!d()?.provisionConnect) throw Object.assign(new Error("bridge"), { code: "SERVICE_UNAVAILABLE" });
    const before = await lookupIp();
    setStep(ts(lang, "stepConnect"));
    const acct = account.replace(/\D/g, "");
    must(await d().provisionConnect(acct, ""));
    setAccount(""); setAccountSaved(true); // number now vaulted in service only
    onConnected("wireguard");
    await checkIp(before);
  });

  const home = () => run("home", async () => {
    if (!consent) throw Object.assign(new Error("consent"), { code: "CONSENT_REQUIRED" });
    if (!d()?.homeSetup) throw Object.assign(new Error("bridge"), { code: "SERVICE_UNAVAILABLE" });
    const before = await lookupIp();
    setStep(ts(lang, "stepSetup"));
    must(await d().homeSetup(homeKind, true)); // UAC admin prompt, never silent
    setStep(ts(lang, "stepConnect"));
    if (homeKind === "wireguard") {
      must(await d().homePeerConnect());
      await save("home-wireguard", "");
    } else {
      must(await d().vpnhoodProvisionFile());
      must(await d().vpnhoodConnect(true));
      await save("vpnhood", "");
    }
    onConnected(homeKind === "wireguard" ? "home-wireguard" : "vpnhood");
    await checkIp(before);
    setMsg(m => `${m} ${ts(lang, "routerNote")}`);
  });

  const importFile = (f: File) => run("import", async () => {
    needBridge();
    const text = await f.text();
    const v = validateImport(text);
    if (!v.ok || !v.connectVia) throw Object.assign(new Error(v.detail), { plain: `${ts(lang, "errConfig")} ${v.detail}` });
    const before = await lookupIp();
    setStep(ts(lang, "stepConnect"));
    const proxyKind = v.connectVia.startsWith("proxyStart:") ? v.connectVia.slice(11) : null;
    if (proxyKind) { must(await d().proxyStart(proxyKind, text.trim())); await save(`proxy:${proxyKind}`, text.trim()); }
    else if (v.connectVia === "connectWireGuard") { must(await d().connectWireGuard(text, false)); await save("wireguard", text); }
    else if (v.connectVia === "openVpnStart") { must(await d().openVpnStart(text)); await save("openvpn", text); }
    else if (v.connectVia === "amneziaStart") { must(await d().amneziaStart(text)); await save("amnezia", text); }
    else throw Object.assign(new Error(v.connectVia), { code: "INVALID_CONFIG" });
    onConnected(proxyKind ? `proxy:${proxyKind}` : v.connectVia);
    await checkIp(before);
  });

  const free = (kind: "tor" | "warp") => run(kind, async () => {
    needBridge();
    const before = await lookupIp();
    setStep(ts(lang, "stepConnect"));
    must(kind === "tor" ? await d().torStart() : await d().warpConnect());
    await save(kind, "");
    onConnected(kind);
    await checkIp(before);
  });

  const btn = { fontSize: 15, padding: "12px 16px", width: "100%", textAlign: "left" as const };
  return <div id="simple-connect-panel" className="free-connect" role="region" aria-label={ts(lang, "title")}>
    <b style={{ fontSize: 17 }}>{ts(lang, "title")}</b>
    <small>{ts(lang, "note")}</small>
    {step && <small role="status">⏳ {step}</small>}
    {msg && <div role="alert" style={{ border: "1px solid #e5484d", borderRadius: 8,
      padding: "10px 12px", fontSize: 15 }}>{msg}
      {failed && <button className="outline" style={{ marginLeft: 10 }} disabled={busy !== ""}
        onClick={failed}>{ts(lang, "retry")}</button>}</div>}
    <div className="free-option"><span>
      <b>{ts(lang, "wicked")}</b><small>{ts(lang, "wickedBody")}</small>
      {accountSaved
        ? <small>{ts(lang, "accountSaved")}</small>
        : <input value={account} onChange={e => setAccount(e.target.value)}
            placeholder={ts(lang, "accountPh")} inputMode="numeric" autoComplete="off"
            aria-label="Wicked account number" style={{ display: "block", marginTop: 8,
              padding: "10px 12px", fontSize: 16, width: "100%" }} />}
    </span><span>
      <button className="outline" style={btn} disabled={busy !== ""} onClick={() => void wicked()}>
        {busy === "wicked" ? ts(lang, "working") : ts(lang, "wickedBtn")}</button>
    </span></div>
    <div className="free-option"><span>
      <b>{ts(lang, "home")}</b><small>{ts(lang, "homeBody")}</small>
      <label><input type="radio" name="homeKind" checked={homeKind === "wireguard"}
        onChange={() => setHomeKind("wireguard")} /> {ts(lang, "homeWg")}</label>
      <label style={{ display: "block" }}><input type="radio" name="homeKind" checked={homeKind === "vpnhood"}
        onChange={() => setHomeKind("vpnhood")} /> {ts(lang, "homeVh")}</label>
      <label style={{ display: "block" }}><input type="checkbox" checked={consent}
        onChange={e => setConsent(e.target.checked)} /> {ts(lang, "consent")}</label>
    </span><span>
      <button className="outline" style={btn} disabled={busy !== "" || !consent} onClick={() => void home()}>
        {busy === "home" ? ts(lang, "working") : ts(lang, "homeBtn")}</button>
    </span></div>
    <div className="free-option"><span>
      <b>{ts(lang, "import")}</b><small>{ts(lang, "importBody")}</small>
    </span><span>
      <button className="outline" style={btn} disabled={busy !== ""} onClick={() => fileRef.current?.click()}>
        {busy === "import" ? ts(lang, "working") : ts(lang, "importBtn")}</button>
    </span></div>
    <div className="free-option"><span>
      <b>{ts(lang, "free")}</b><small>{ts(lang, "freeBody")}</small>
    </span><span>
      <button className="outline" style={btn} disabled={busy !== ""} onClick={() => void free("tor")}>
        {busy === "tor" ? ts(lang, "working") : ts(lang, "torBtn")}</button>
      <button className="outline" style={btn} disabled={busy !== ""} onClick={() => void free("warp")}>
        {busy === "warp" ? ts(lang, "working") : ts(lang, "warpBtn")}</button>
    </span></div>
    <input ref={fileRef} type="file" accept=".conf,.ovpn,text/plain" hidden aria-label="Tunnel config file"
      onChange={e => { const f = e.target.files?.[0]; if (f) void importFile(f); e.target.value = ""; }} />
  </div>;
}
