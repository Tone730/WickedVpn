import { useMemo, useState } from "react";
import { EyeOff, ShieldAlert } from "lucide-react";
import type { Lang } from "../lib/enhance2";
import { DEFAULT_STACK, HIDE_METHODS, LOCAL_ENDPOINTS, TOR_BUNDLE_PLAN, WARP_COMMANDS,
  buildStack, generateDnscryptToml, generateTorrc, parseWarpStatus, t10,
  validateBridgeLine, validateOnionAddress } from "../lib/layers";

export function LayersPanel({ lang }: { lang: Lang }) {
  const [stack, setStack] = useState<string[]>(DEFAULT_STACK);
  const [bridge, setBridge] = useState("");
  const [onion, setOnion] = useState("");
  const [warpOut, setWarpOut] = useState("");
  const verdict = useMemo(() => buildStack(stack), [stack]);
  const bridgeCheck = bridge.trim() ? validateBridgeLine(bridge) : null;
  const onionCheck = onion.trim() ? validateOnionAddress(onion) : null;
  const warp = warpOut.trim() ? parseWarpStatus(warpOut) : null;
  const torrc = useMemo(() => generateTorrc({ bridges: bridge.trim() && bridgeCheck?.ok ? [bridge] : [] }), [bridge, bridgeCheck?.ok]);
  const toggle = (id: string) => setStack(s => s.includes(id) ? s.filter(x => x !== id) : [...s, id]);
  return <section className="panel" aria-label={t10(lang, "title")}>
    <h2><EyeOff size={16}/> {t10(lang, "title")}</h2>
    <p className="muted">{t10(lang, "honest")}</p>
    <ul>{HIDE_METHODS.map(m => <li key={m.id}><b>{m.name}</b> — {m.status} · speed cost {m.speedCost}
      {" · "}{m.sellable ? t10(lang, "sellable") : t10(lang, "ownUse")}<br/>
      <span>{m.hidesIpFrom}</span><br/><span className="muted">{m.how}</span><br/>
      <span className="muted"><ShieldAlert size={12}/> {m.tos}</span>{" "}
      <a href={m.url} target="_blank" rel="noreferrer">Official page ↗</a></li>)}</ul>
    <h3>{t10(lang, "stack")}</h3>
    {HIDE_METHODS.map(m => <label key={m.id} style={{ display: "block" }}>
      <input type="checkbox" checked={stack.includes(m.id)} onChange={() => toggle(m.id)}/> {m.name}</label>)}
    <p role="status">Anonymity {verdict.anonymityEstimate}/100 ({t10(lang, "estimate")}) · speed: {verdict.speedLabel}
      {" · "}{verdict.sellable ? t10(lang, "sellable") : t10(lang, "ownUse")}</p>
    {verdict.errors.map(e => <p key={e} role="alert">⛔ {e}</p>)}
    {verdict.warnings.map(w => <p key={w} className="muted">⚠️ {w}</p>)}
    <ol>{verdict.steps.map(s => <li key={s}>{s}</li>)}</ol>
    <h3>{t10(lang, "bridges")}</h3>
    <input value={bridge} onChange={e => setBridge(e.target.value)} size={60}
      placeholder="obfs4 1.2.3.4:443 FINGERPRINT cert=… iat-mode=0" aria-label={t10(lang, "bridges")}/>
    {bridgeCheck && <p role="status">{bridgeCheck.ok ? `✅ ${bridgeCheck.transport} bridge looks valid` : `⛔ ${bridgeCheck.errors.join("; ")}`}
      {bridgeCheck.warnings.map(w => <span key={w} className="muted"> ⚠️ {w}</span>)}</p>}
    <details><summary>Generated torrc (client only)</summary><pre>{torrc.torrc}</pre></details>
    <details><summary>Tor bundle plan (official tor.exe, signature-verified)</summary>
      <ol>{TOR_BUNDLE_PLAN.map(s => <li key={s}>{s}</li>)}</ol></details>
    <h3>{t10(lang, "onion")}</h3>
    <input value={onion} onChange={e => setOnion(e.target.value)} size={60}
      placeholder="….onion" aria-label={t10(lang, "onion")}/>
    {onionCheck && <p role="status">{onionCheck.ok ? "✅ v3 onion address" : `⛔ ${onionCheck.errors.join("; ")}`}</p>}
    <h3>{t10(lang, "warp")}</h3>
    <p className="muted">Run <code>{WARP_COMMANDS.status}</code> in the official client and paste the output. {WARP_COMMANDS.note}</p>
    <textarea value={warpOut} onChange={e => setWarpOut(e.target.value)} rows={3} cols={60}
      placeholder="Status update: Connected" aria-label={t10(lang, "warp")}/>
    {warp && <p role="status">{warp.state} — {warp.note}</p>}
    <details><summary>Local anonymity endpoints + DNSCrypt config</summary>
      <ul>{LOCAL_ENDPOINTS.map(e => <li key={e.id}><b>{e.name}</b> {e.protocol}://{e.host}:{e.port} — {e.note}</li>)}</ul>
      <pre>{generateDnscryptToml().toml}</pre></details>
  </section>;
}
