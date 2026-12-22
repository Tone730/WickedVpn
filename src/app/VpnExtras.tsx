import { useEffect, useState } from "react";
import {
  classifyDnsLeak, classifyIpv6, classifyWebRtc, parseIceCandidate,
  computeDownloadMbps, validateSpeedEndpoint, summarizeLatency,
  mergeAutomationRules, shouldAutoConnect, buildDiagnostics,
  verifySignedDirectory, PINNED_DIRECTORY_PUBLIC_KEY_B64,
  type AutomationRules, type LeakResult,
} from "../lib/vpn-extras";
import type { VpnLocation } from "../lib/vpn-core";

// Leak + speed checks and automation/diagnostics/directory panels.
// Honesty rules: browser leak checks are INDICATIVE only (never a fake
// "pass"), speed download runs only against an endpoint the user specifies,
// and every automation toggle defaults OFF.

const NOT_RUN: LeakResult[] = [
  { check: "dns", status: "not-run", observed: [], detail: "Not run yet. A browser cannot see your system DNS resolver — this check needs a leak-test endpoint you specify." },
  { check: "ipv6", status: "not-run", observed: [], detail: "Not run yet. Needs an IP-echo endpoint you specify." },
  { check: "webrtc", status: "not-run", observed: [], detail: "Not run yet. Gathers this browser's ICE candidates locally." },
];
const splitList = (v: string) => v.split(/[\s,]+/).map(s => s.trim()).filter(Boolean);
function httpsUrl(raw: string): string | null {
  try { const u = new URL(raw.trim()); return u.protocol === "https:" && !u.username ? u.href : null; }
  catch { return null; }
}

export function LeakSpeedPanel() {
  const [results, setResults] = useState<LeakResult[]>(NOT_RUN);
  const [busy, setBusy] = useState("");
  const [expectedDns, setExpectedDns] = useState(""), [dnsEndpoint, setDnsEndpoint] = useState("");
  const [echoEndpoint, setEchoEndpoint] = useState(""), [tunnelV6, setTunnelV6] = useState(false);
  const [expectedExit, setExpectedExit] = useState(""), [stunUrl, setStunUrl] = useState("");
  const [probeHost, setProbeHost] = useState(""), [latencyMsg, setLatencyMsg] = useState("Not run.");
  const [speedUrl, setSpeedUrl] = useState(""),
    [speedMsg, setSpeedMsg] = useState("Not run — no endpoint specified. Wicked has no hidden speed server; paste a file URL you trust.");

  const setResult = (r: LeakResult) => setResults(prev => {
    const next = prev.map(x => x.check === r.check ? r : x);
    try { // statuses + counts only — observed addresses are never persisted
      localStorage.setItem("wicked.leakResults", JSON.stringify(
        next.map(x => ({ check: x.check, status: x.status, observed: Array(x.observed.length).fill("") }))));
    } catch { /* storage unavailable */ }
    return next;
  });

  const runDns = async () => {
    const url = httpsUrl(dnsEndpoint);
    if (!url) { setResult({ ...classifyDnsLeak([], splitList(expectedDns)),
      detail: "Not run: specify an https leak-test endpoint that returns JSON like {\"resolvers\":[\"203.0.113.53\"]}. A browser cannot observe the system resolver on its own." }); return; }
    setBusy("dns");
    try {
      const data = await (await fetch(url, { cache: "no-store" })).json();
      const resolvers = [data?.resolvers, data?.dns, data?.servers].find(Array.isArray) ?? [];
      setResult(classifyDnsLeak(resolvers.map(String), splitList(expectedDns)));
    } catch { setResult({ check: "dns", status: "unavailable", observed: [], detail: "The endpoint you specified could not be reached or did not return JSON. Nothing was proven." }); }
    finally { setBusy(""); }
  };
  const runIpv6 = async () => {
    const url = httpsUrl(echoEndpoint);
    if (!url) { setResult({ ...classifyIpv6(null, tunnelV6),
      detail: "Not run: specify an https IP-echo endpoint that returns JSON like {\"ip\":\"203.0.113.9\"}." }); return; }
    setBusy("ipv6");
    try {
      const data = await (await fetch(url, { cache: "no-store" })).json();
      setResult(classifyIpv6(typeof data?.ip === "string" ? data.ip : null, tunnelV6));
    } catch { setResult({ check: "ipv6", status: "unavailable", observed: [], detail: "The endpoint you specified could not be reached or did not return JSON. Nothing was proven." }); }
    finally { setBusy(""); }
  };
  const runWebRtc = async () => {
    setBusy("webrtc");
    try {
      if (typeof RTCPeerConnection === "undefined") throw new Error("no-webrtc");
      const pc = new RTCPeerConnection({ iceServers: stunUrl.trim() ? [{ urls: stunUrl.trim() }] : [] });
      const candidates: ReturnType<typeof parseIceCandidate>[] = [];
      await new Promise<void>(resolve => {
        const done = () => { pc.close(); resolve(); };
        const timer = window.setTimeout(done, 3000);
        pc.onicecandidate = e => {
          if (!e.candidate) { window.clearTimeout(timer); done(); return; }
          const parsed = parseIceCandidate(e.candidate.candidate);
          if (parsed) candidates.push(parsed);
        };
        pc.createDataChannel("wicked-leak-check");
        pc.createOffer().then(o => pc.setLocalDescription(o)).catch(() => { window.clearTimeout(timer); done(); });
      });
      setResult(classifyWebRtc(candidates.filter((c): c is NonNullable<typeof c> => c !== null), splitList(expectedExit)));
    } catch { setResult({ check: "webrtc", status: "unavailable", observed: [], detail: "WebRTC is unavailable in this browser. Nothing was proven." }); }
    finally { setBusy(""); }
  };

  const runLatency = async () => {
    const m = probeHost.trim().match(/^([a-zA-Z0-9.-]+):(\d{1,5})$/);
    if (!m) { setLatencyMsg("Enter host:port of a real server you own or trust."); return; }
    if (!window.wickedDesktop?.probe) { setLatencyMsg("Latency probe needs the desktop app."); return; }
    setBusy("latency"); const samples: number[] = [];
    for (let i = 0; i < 3; i++) {
      try { const r = await window.wickedDesktop.probe(m[1], Number(m[2]));
        if (r.ok && typeof r.ms === "number") samples.push(r.ms); } catch { /* counted below */ }
      if (i < 2) await new Promise(r => window.setTimeout(r, 1100)); // main-process rate limit
    }
    const s = summarizeLatency(samples);
    setLatencyMsg(s ? `TCP connect latency over ${s.count} probe(s): min ${s.min} ms · median ${s.median} ms · max ${s.max} ms`
      : "Probe failed — server unreachable or timed out. No latency was invented.");
    setBusy("");
  };
  const runDownload = async () => {
    const check = validateSpeedEndpoint(speedUrl);
    if (!check.ok) { setSpeedMsg(check.error); return; }
    setBusy("download"); setSpeedMsg("Downloading from your endpoint…");
    const cap = 25_000_000, started = performance.now();
    try {
      const res = await fetch(check.url, { cache: "no-store" });
      if (!res.ok || !res.body) throw new Error("bad-response");
      const reader = res.body.getReader(); let bytes = 0;
      for (;;) { const { done, value } = await reader.read();
        if (done) break; bytes += value.byteLength;
        if (bytes >= cap || performance.now() - started > 20000) { await reader.cancel(); break; } }
      const mbps = computeDownloadMbps(bytes, performance.now() - started);
      setSpeedMsg(mbps === null ? "Too little data arrived to measure — no speed was invented."
        : `Download estimate: ${mbps} Mbps (${(bytes / 1_000_000).toFixed(1)} MB from your endpoint). Browser fetch, not a tunnel benchmark.`);
    } catch { setSpeedMsg("Download failed (network or CORS). The endpoint must allow cross-origin reads. No speed was invented."); }
    finally { setBusy(""); }
  };

  const label = (s: LeakResult["status"]) => s.replace(/-/g, " ").toUpperCase();
  return <>
    <section className="module"><div className="module-title"><div><h2>Leak checks (browser-side, indicative)</h2>
      <p>These run in this browser only. They can flag a likely leak, but they can never prove the whole system is leak-free — there is no fake “pass” here.</p></div>
      <span className="data-tag">INDICATIVE ONLY</span></div>
      {results.map(r => <div className="security-card" key={r.check}><div>
        <b>{r.check === "dns" ? "DNS" : r.check === "ipv6" ? "IPv6" : "WebRTC"} — {label(r.status)}</b>
        <small>{r.detail}{r.observed.length ? ` Observed: ${r.observed.join(", ")}` : ""}</small></div>
        <span>{label(r.status)}</span></div>)}
      <div className="form-grid">
        <label>EXPECTED TUNNEL DNS (COMMA-SEPARATED)<input value={expectedDns} onChange={e => setExpectedDns(e.target.value)} placeholder="10.8.0.1"/></label>
        <label>DNS LEAK-TEST ENDPOINT (HTTPS, YOURS)<input value={dnsEndpoint} onChange={e => setDnsEndpoint(e.target.value)} placeholder="https://example.com/dns-check"/></label>
        <label>IP-ECHO ENDPOINT (HTTPS, YOURS)<input value={echoEndpoint} onChange={e => setEchoEndpoint(e.target.value)} placeholder="https://example.com/ip"/></label>
        <label>EXPECTED TUNNEL EXIT IP<input value={expectedExit} onChange={e => setExpectedExit(e.target.value)} placeholder="198.51.100.7"/></label>
        <label>STUN SERVER FOR WEBRTC (OPTIONAL)<input value={stunUrl} onChange={e => setStunUrl(e.target.value)} placeholder="stun:stun.example.com:3478"/></label>
      </div>
      <div className="setting-row"><div><b>Tunnel carries IPv6</b><small>Only turn this on if your tunnel really routes IPv6.</small></div>
        <button className={tunnelV6 ? "switch-control on" : "switch-control"} onClick={() => setTunnelV6(v => !v)} aria-pressed={tunnelV6} aria-label="Toggle tunnel carries IPv6"><i/></button></div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button className="primary-action" disabled={busy !== ""} onClick={runDns}>Check DNS</button>
        <button className="primary-action" disabled={busy !== ""} onClick={runIpv6}>Check IPv6</button>
        <button className="primary-action" disabled={busy !== ""} onClick={runWebRtc}>Check WebRTC</button>
      </div>
      <div className="module-foot">Without a STUN server, WebRTC only reveals local candidates and the result stays inconclusive. Endpoints you enter are contacted only when you press a check button.</div>
    </section>
    <section className="module"><div className="module-title"><div><h2>Speed test</h2>
      <p>Real measurements only: TCP latency to a server you name, and download throughput from a file URL you name.</p></div>
      <span className="data-tag">NO HIDDEN SERVER</span></div>
      <div className="form-grid">
        <label>LATENCY HOST:PORT<input value={probeHost} onChange={e => setProbeHost(e.target.value)} placeholder="vpn.example.com:51820"/></label>
        <label>DOWNLOAD FILE URL (HTTPS, YOURS)<input value={speedUrl} onChange={e => setSpeedUrl(e.target.value)} placeholder="https://example.com/10mb.bin"/></label>
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button className="primary-action" disabled={busy !== ""} onClick={runLatency}>Measure latency</button>
        <button className="primary-action" disabled={busy !== ""} onClick={runDownload}>Measure download</button>
      </div>
      <div className="module-foot">Latency: {latencyMsg}</div>
      <div className="module-foot">Download: {speedMsg}</div>
    </section>
  </>;
}

export function AutomationPanel(props: {
  phase: string; selectedLocationId: string | null;
  favoritesCount: number; recentsCount: number; directoryCount: number;
  onDirectoryVerified: (locations: VpnLocation[]) => void;
}) {
  const [rules, setRules] = useState<AutomationRules>(() => {
    try { return mergeAutomationRules(JSON.parse(localStorage.getItem("wicked.automationRules") || "{}")); }
    catch { return mergeAutomationRules({}); }
  });
  const [ssidInput, setSsidInput] = useState(""), [wifiTest, setWifiTest] = useState(""), [wifiMsg, setWifiMsg] = useState("");
  const [shellMsg, setShellMsg] = useState("");
  const [diagPreview, setDiagPreview] = useState("");
  const [envelope, setEnvelope] = useState(""), [testKey, setTestKey] = useState(""), [dirMsg, setDirMsg] = useState("");

  useEffect(() => { localStorage.setItem("wicked.automationRules", JSON.stringify(rules)); }, [rules]);
  // Sync tray/notifications to the desktop shell; both stay OFF unless the
  // user turned them on here. Guarded: plain browser has no shell.
  useEffect(() => {
    const d = window.wickedDesktop; if (!d?.setTray && !d?.setNotifications) return;
    void (async () => {
      const notes: string[] = [];
      try { const r = await d.setTray?.(rules.trayEnabled);
        if (r && !r.ok) notes.push("Tray unavailable: " + (r.error || "unknown")); } catch { notes.push("Tray unavailable."); }
      try { const r = await d.setNotifications?.(rules.notificationsEnabled);
        if (r && !r.ok) notes.push("Notifications unavailable: " + (r.error || "unknown")); } catch { notes.push("Notifications unavailable."); }
      setShellMsg(notes.join(" "));
    })();
  }, [rules.trayEnabled, rules.notificationsEnabled]);

  const flip = (k: "autoConnectOnLaunch" | "autoConnectOnUntrustedWifi" | "trayEnabled" | "notificationsEnabled") =>
    setRules(r => ({ ...r, [k]: !r[k] }));
  const toggle = (k: Parameters<typeof flip>[0], title: string, desc: string) =>
    <div className="setting-row" key={k}><div><b>{title}</b><small>{desc}</small></div>
      <button className={rules[k] ? "switch-control on" : "switch-control"} onClick={() => flip(k)}
        aria-pressed={rules[k]} aria-label={"Toggle " + title}><i/></button></div>;

  const exportDiagnostics = () => {
    let vpnSettings: unknown = {}, leakResults: LeakResult[] = [];
    try { vpnSettings = JSON.parse(localStorage.getItem("wicked.vpnSettings") || "{}"); } catch { /* empty */ }
    try { leakResults = JSON.parse(localStorage.getItem("wicked.leakResults") || "[]"); } catch { /* empty */ }
    const diag = buildDiagnostics({
      appVersion: "0.2.0", phase: props.phase, selectedLocationId: props.selectedLocationId,
      vpnSettings, automation: rules, favoritesCount: props.favoritesCount,
      recentsCount: props.recentsCount, directoryCount: props.directoryCount,
      leakResults: Array.isArray(leakResults) ? leakResults : [], userAgent: navigator.userAgent,
    });
    const text = JSON.stringify(diag, null, 2);
    setDiagPreview(text);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: "application/json" }));
    a.download = "wicked-vpn-diagnostics.json"; a.click();
    URL.revokeObjectURL(a.href);
  };

  const applyDirectoryUpdate = async () => {
    const usingTestKey = !PINNED_DIRECTORY_PUBLIC_KEY_B64 && testKey.trim() !== "";
    const result = await verifySignedDirectory(envelope, PINNED_DIRECTORY_PUBLIC_KEY_B64 ?? (testKey.trim() || null));
    if (!result.ok) { setDirMsg(result.error); return; }
    try { localStorage.setItem("wicked.verifiedDirectory", JSON.stringify(result.locations)); } catch { /* storage unavailable */ }
    props.onDirectoryVerified(result.locations);
    setDirMsg(`Verified ${result.locations.length} server(s) and added them to Locations.` +
      (usingTestKey ? " NOTE: verified against a key YOU pasted — that proves the signer holds that key, not that it is Wicked. No pinned Wicked key exists yet." : ""));
  };

  return <>
    <section className="module"><div className="module-title"><div><h2>Automation (all OFF by default)</h2>
      <p>Nothing here runs until you turn it on. Auto-connect still needs a selected location and a working engine.</p></div>
      <span className="data-tag">OPT-IN ONLY</span></div>
      {toggle("autoConnectOnLaunch", "Auto-connect on launch", "When the app opens and a location is selected, try to connect once.")}
      {toggle("autoConnectOnUntrustedWifi", "Auto-connect on untrusted Wi-Fi", "Connect when the Wi-Fi name is not in your trusted list. OS Wi-Fi detection is not wired yet — the rule is only evaluated when a network name is known, never guessed.")}
      {toggle("trayEnabled", "System tray icon", "Desktop app only. Adds a tray icon with Show / Quit.")}
      {toggle("notificationsEnabled", "Desktop notifications", "Desktop app only. Connection notices from the shell.")}
      {shellMsg && <div className="module-foot">{shellMsg}</div>}
      {!window.wickedDesktop && <div className="module-foot">Tray and notifications need the desktop app; in a plain browser these toggles only save the preference.</div>}
      <div className="form-grid">
        <label>TRUSTED WI-FI NAMES (COMMA-SEPARATED)
          <input value={ssidInput} onChange={e => setSsidInput(e.target.value)}
            placeholder={rules.trustedSsids.join(", ") || "HomeWifi, Office"} /></label>
        <label>TEST A WI-FI NAME AGAINST THE RULE
          <input value={wifiTest} onChange={e => setWifiTest(e.target.value)} placeholder="CoffeeShop" /></label>
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button className="primary-action" onClick={() =>
          setRules(r => mergeAutomationRules({ ...r, trustedSsids: splitList(ssidInput) }))}>Save trusted Wi-Fi</button>
        <button className="primary-action" onClick={() => {
          const v = shouldAutoConnect(rules, { kind: "wifi", ssid: wifiTest || null });
          setWifiMsg((v.connect ? "Would auto-connect: " : "Would not auto-connect: ") + v.reason);
        }}>Test rule</button>
      </div>
      {rules.trustedSsids.length > 0 && <div className="module-foot">Trusted: {rules.trustedSsids.join(", ")}</div>}
      {wifiMsg && <div className="module-foot">{wifiMsg}</div>}
    </section>
    <section className="module"><div className="module-title"><div><h2>Diagnostics export (redacted)</h2>
      <p>Built locally. No keys, no IP addresses, no account number, no emails — secret fields are dropped and addresses are reduced to counts.</p></div>
      <span className="data-tag">REDACTED</span></div>
      <button className="primary-action" onClick={exportDiagnostics}>Export diagnostics JSON</button>
      {diagPreview && <pre style={{ whiteSpace: "pre-wrap", fontSize: 10, maxHeight: 240, overflow: "auto" }}>{diagPreview}</pre>}
    </section>
    <section className="module"><div className="module-title"><div><h2>Server directory update (signed)</h2>
      <p>Paste a signed update envelope: {"{\"payload\":\"<JSON string>\",\"signature\":\"<base64 Ed25519>\"}"}. Unsigned or badly-signed updates are rejected and the directory is left unchanged.
      {PINNED_DIRECTORY_PUBLIC_KEY_B64 ? "" : " No pinned Wicked signing key exists yet, so updates are refused unless you paste a key to test with."}</p></div>
      <span className="data-tag">ED25519 REQUIRED</span></div>
      <textarea value={envelope} onChange={e => setEnvelope(e.target.value)} rows={5} style={{ width: "100%" }}
        placeholder='{"payload":"[{...}]","signature":"..."}' />
      {!PINNED_DIRECTORY_PUBLIC_KEY_B64 && <div className="form-grid">
        <label>TEST PUBLIC KEY (BASE64, UNTRUSTED ANCHOR)<input value={testKey} onChange={e => setTestKey(e.target.value)} placeholder="base64 Ed25519 public key"/></label>
      </div>}
      <button className="primary-action" onClick={applyDirectoryUpdate}>Verify &amp; apply update</button>
      {dirMsg && <div className="module-foot">{dirMsg}</div>}
    </section>
  </>;
}
