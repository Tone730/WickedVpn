import { useState } from "react";
import { CATEGORY_ROUTES, MORE_PROVIDERS, OBFUSCATION, PROOF_STEPS, SERVER_ROUTES,
  SIGNING_CHECKLIST, T6, TUN_ENGINES, benchmarkVerdict, buildTorPluggable,
  buildWgOverWs, categoryRoute, dedicatedIpToken, proofVerdict, tunRoutePlan,
  updateDecision, validateAmneziaParams, validateBackendEnv,
  validateDirectoryServer, validatePortForward, wizardProgress,
  type ServerRoute } from "../lib/methods6";
import type { Lang } from "../lib/enhance2";

// v0.5.8 expansion 2: first-server + backend wizards, proof paths,
// TUN plan, obfuscation, benchmark vs Mullvad, port-forward, categories,
// updater/signing, more providers. EN/ES, honest labels, OFF defaults.
export function Methods6Panel({ lang }: { lang: Lang }) {
  const es = lang === "es";
  const [msg, setMsg] = useState("");
  const [route, setRoute] = useState<ServerRoute>("home");
  const [done, setDone] = useState<number[]>([]);
  const [host, setHost] = useState("");
  const [category, setCategory] = useState("gaming");
  const w = wizardProgress(route, done);

  function tools() {
    const dir = validateDirectoryServer({ name: "Wicked US 1", host: host || "203.0.113.10",
      port: 51820, city: "New York", country: "US", protocol: "wireguard" });
    const env = validateBackendEnv({ ADMIN_TOKEN: "x".repeat(32), DATA_FILE: "/var/lib/wicked/data.json" });
    const proof = proofVerdict({});
    const tun = tunRoutePlan(host || "203.0.113.10");
    const ws = buildWgOverWs("wss://vpn.example.com");
    const amn = validateAmneziaParams({ Jc: 4, Jmin: 40, Jmax: 70, H1: 100, H2: 200, H3: 300, H4: 400 });
    const snow = buildTorPluggable("snowflake");
    const bench = benchmarkVerdict([], [], false);
    const pf = validatePortForward("pro", [40001]);
    const dip = dedicatedIpToken("us-1", 1);
    const cat = categoryRoute(category);
    const upd = updateDecision("0.5.8", "0.5.8", false);
    setMsg([
      dir.ok ? `Directory: ${dir.payload.name} added disabled until verified` : `Directory: ${dir.error}`,
      `Backend env ok=${env.ok} warnings=${env.warnings.length}`,
      `Kill-switch proof: ${proof.verdict} (${proof.missing.length} unmeasured)`,
      tun.ok ? `TUN plan: ${tun.routes.length} routes` : `TUN: ${tun.error}`,
      ws.ok ? "WG-over-WS command ready" : ws.error,
      amn.ok ? "AmneziaWG params ok" : amn.error,
      snow.ok ? "Snowflake torrc ready (guide)" : snow.error,
      `Benchmark: ${bench.verdict}`,
      pf.ok ? "Port-forward NAT sync ready (own server)" : pf.error,
      dip.ok ? dip.label : dip.error,
      cat.ok ? `${cat.route.label}: ${cat.route.method}` : cat.error,
      upd.ok ? `Update available: ${upd.updateAvailable} (never auto-install)` : upd.error,
      `${MORE_PROVIDERS.length} more providers researched · ${OBFUSCATION.length} obfuscation transports · ${TUN_ENGINES.length} TUN engines`,
    ].join(" · "));
  }
  const r = SERVER_ROUTES.find(x => x.id === route)!;
  return <section className="module" aria-label={T6.title[es ? 1 : 0]}>
    <div className="module-title"><div><h2>{T6.title[es ? 1 : 0]} v0.5.8</h2>
      <p>{es ? "Primer servidor real, backend, pruebas y benchmark. Nada falso: sin servidor aprovisionado no hay ubicación Wicked activa."
        : "First real server, backend, proof paths and benchmark. No fake anything: no provisioned server = no live Wicked location."}</p></div>
      <span className="data-tag">v0.5.8</span></div>
    <div className="setting-row"><div><b>{T6.wizard[es ? 1 : 0]}</b>
      <small>{r.cost} · {r.card}</small></div>
      <select aria-label="Server route" value={route}
        onChange={e => { setRoute(e.target.value as ServerRoute); setDone([]); }}>
        {SERVER_ROUTES.map(x => <option key={x.id} value={x.id}>{x.label}</option>)}</select></div>
    {r.steps.map((s, i) => <div className="setting-row" key={s}><div><small>{i + 1}. {s}</small></div>
      <button className={done.includes(i) ? "switch-control on" : "switch-control"}
        aria-pressed={done.includes(i)} aria-label={`Step ${i + 1} done`}
        onClick={() => setDone(d => d.includes(i) ? d.filter(x => x !== i) : [...d, i])}><i /></button></div>)}
    <div className="setting-row"><div><b>{w.ok ? `${w.percent}%` : ""}</b>
      <small>{w.ok ? `${es ? "Siguiente" : "Next"}: ${w.nextStep} · ${r.command}` : ""}</small></div></div>
    <div className="setting-row"><div><b>{T6.proof[es ? 1 : 0]}</b>
      <small>{PROOF_STEPS.map(s => s.label).join(" → ")}</small></div></div>
    <div className="setting-row"><div><b>{T6.bench[es ? 1 : 0]}</b>
      <small>{es ? "Mantén Mullvad $5/mes hasta ganar el benchmark + prueba kill-switch."
        : "Keep Mullvad $5/mo until benchmark wins + kill-switch proof PASS."}</small></div>
      <input aria-label="Server host or IP" placeholder="203.0.113.10 / vpn.example.com"
        value={host} onChange={e => setHost(e.target.value)} />
      <select aria-label="Category" value={category} onChange={e => setCategory(e.target.value)}>
        {CATEGORY_ROUTES.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}</select></div>
    <div className="setting-row"><div><b>{es ? "Firma de código" : "Code signing"}</b>
      <small>{SIGNING_CHECKLIST.map(s => `${s.done ? "✓" : "○"} ${s.label}`).join(" · ")}</small></div></div>
    <button className="outline" onClick={tools}>
      {es ? "Probar herramientas v0.5.8" : "Run v0.5.8 tools check"}</button>
    {msg && <p role="status">{msg}</p>}
  </section>;
}
