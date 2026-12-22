// v0.5.8: maximal wired expansion round 2.
// WIRED/REAL: first-real-server wizard (route steps + command pack +
// directory payload validation), backend deploy wizard (env validation +
// deploy/health commands), kill-switch + split-tunnel proof paths (never
// PASS unmeasured), TUN route plan + license-safe engine catalog,
// obfuscation config builders/validators, gaming benchmark vs Mullvad
// (median math, KEEP MULLVAD unless beaten + proof), port-forward request
// validation + NAT sync payload, dedicated-IP token, category routing
// rules, updater version compare, signing checklist, more free/trial
// providers research (official links, warnings, own-use only).
// HONEST: no Wicked server is live until John provisions one; proxy !=
// full-device; TUN engines GPL are export/guide, not bundled for sale.
export const T6: Record<string, [string, string]> = {
  title: ["Expansion pack 2: first server, proof, benchmark", "Expansión 2: primer servidor, prueba, benchmark"],
  wizard: ["First real server wizard", "Asistente primer servidor real"],
  backend: ["Backend deploy wizard", "Asistente despliegue backend"],
  proof: ["Kill-switch / split proof path", "Ruta de prueba kill-switch / dividido"],
  bench: ["Gaming benchmark vs Mullvad", "Benchmark gaming vs Mullvad"],
};

// ---- first real server wizard ---------------------------------------------
export type ServerRoute = "home" | "oracle" | "vps" | "vpnhood" | "proxy-pack";
export const SERVER_ROUTES: { id: ServerRoute; label: string; cost: string;
  card: string; steps: string[]; command: string }[] = [
  { id: "home", label: "Home PC / router (WireGuard)", cost: "$0", card: "No card — only no-card route",
    steps: ["Check public IP (not CGNAT) in Home server panel", "Forward UDP 51820 on router to this PC",
      "Generate home configs, start home server", "Import peer config on phone/laptop, handshake + IP moves"],
    command: "# In-app: Settings → Home server → generate → start. Router: forward UDP 51820." },
  { id: "oracle", label: "Oracle Cloud Always Free (own WireGuard)", cost: "$0 Always Free",
    card: "Card required to verify (not charged); idle reclaim risk; risky to sell on",
    steps: ["Create Always Free ARM/AMD instance (Ubuntu)", "Open UDP 51820 in Oracle security list + host firewall",
      "Run provision script over SSH", "Verify handshake, add server in Admin directory"],
    command: "sudo bash server/deploy/provision-first-server.sh && sudo bash server/deploy/verify-server.sh" },
  { id: "vps", label: "Paid VPS (own WireGuard, sellable route)", cost: "~$5/mo class",
    card: "Card/payment to host; choose anti-DDoS host for selling",
    steps: ["Create Ubuntu VPS, note public IP", "Open UDP 51820", "Run provision script",
      "Verify + add to Admin; enable peer-sync cron"],
    command: "sudo bash server/deploy/provision-first-server.sh && sudo bash server/deploy/verify-server.sh" },
  { id: "vpnhood", label: "VpnHood SERVER (original engine)", cost: "$0 software + host",
    card: "Host rules apply (home/Oracle/VPS above)",
    steps: ["Linux host with public IP, 443 tcp+udp open", "Run server/vpnhood/install.sh --yes",
      "Generate access key on server (vhserver gen)", "Import vh: key in app, consent, connect, IP moves"],
    command: "sudo bash server/vpnhood/install.sh --yes" },
  { id: "proxy-pack", label: "Own-proxy pack (SS/Xray/Hysteria/wstunnel/chisel)", cost: "$0 software + host",
    card: "Host rules apply; proxy != full-device VPN",
    steps: ["Linux host, ports open per engine", "Run server/own-proxy/install.sh (dry-run first)",
      "Copy generated link from server only", "Paste link in app Connect, system-proxy on, IP moves"],
    command: "bash server/own-proxy/install.sh --dry-run" },
];
export function wizardProgress(route: ServerRoute, doneSteps: number[]) {
  const r = SERVER_ROUTES.find(x => x.id === route);
  if (!r) return { ok: false as const, error: "Unknown route." };
  const done = [...new Set(doneSteps)].filter(i => i >= 0 && i < r.steps.length).sort((a, b) => a - b);
  const next = r.steps.findIndex((_, i) => !done.includes(i));
  return { ok: true as const, route: r, done, total: r.steps.length,
    percent: Math.round(done.length / r.steps.length * 100),
    nextStep: next === -1 ? "All steps checked — prove handshake + IP move, then add to Admin." : r.steps[next],
    live: false, note: "Checked steps ≠ live server. Live only after real handshake + exit IP moves." };
}
const HOST_RE = /^([a-z0-9-]+\.)*[a-z0-9-]+\.[a-z]{2,}$/i;
const IPV4_RE = /^(\d{1,3}\.){3}\d{1,3}$/;
export function validateDirectoryServer(s: { name?: string; host?: string; port?: number;
  city?: string; country?: string; protocol?: string }) {
  if (!s.name || s.name.length < 2 || s.name.length > 60) return { ok: false as const, error: "Name 2–60 chars." };
  const host = String(s.host ?? "").trim();
  const ipOk = IPV4_RE.test(host) && host.split(".").every(o => Number(o) <= 255);
  if (!ipOk && !HOST_RE.test(host)) return { ok: false as const, error: "Host must be a public IP or hostname." };
  if (/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|127\.)/.test(host))
    return { ok: false as const, error: "Private/LAN host cannot be a public directory server." };
  if (!Number.isInteger(s.port) || (s.port as number) < 1 || (s.port as number) > 65535)
    return { ok: false as const, error: "Port 1–65535." };
  if (!["wireguard", "amneziawg", "openvpn", "vpnhood"].includes(String(s.protocol)))
    return { ok: false as const, error: "Protocol wireguard|amneziawg|openvpn|vpnhood." };
  if (!s.city || !s.country) return { ok: false as const, error: "City + country required (real location, no faking)." };
  return { ok: true as const, payload: { name: s.name, host, port: s.port, city: s.city,
    country: s.country, protocol: s.protocol, enabled: false },
    note: "Added disabled; enable in Admin only after verify-server + handshake pass." };
}

// ---- backend deploy wizard -------------------------------------------------
export function validateBackendEnv(env: Record<string, string>) {
  const errs: string[] = []; const warns: string[] = [];
  if ((env.ADMIN_TOKEN ?? "").length < 24) errs.push("ADMIN_TOKEN must be 24+ chars (generate on server, never paste in chat).");
  if (!env.DATA_FILE) errs.push("DATA_FILE required or grants vanish on restart.");
  if (!env.ACCESS_PRIVATE_KEY_B64) warns.push("No signing key: access tokens disabled until set.");
  const domain = String(env.DOMAIN ?? "");
  if (domain && !HOST_RE.test(domain)) errs.push("DOMAIN must be a hostname you control.");
  if (!domain) warns.push("No domain/TLS yet: admin over plain HTTP is not sellable.");
  if (env.STRIPE_WEBHOOK_SECRET && !env.STRIPE_CHECKOUT_URL) warns.push("Stripe webhook set but no checkout URL: payments still off.");
  return { ok: errs.length === 0, errors: errs, warnings: warns,
    commands: ["sudo bash server/deploy/deploy-backend.sh",
      domain ? `curl -fsS https://${domain}/health` : "curl -fsS http://127.0.0.1:8787/health",
      "sudo bash server/deploy/backup.sh"],
    note: "Secrets are set on the server only; this checker never stores or sends them." };
}

// ---- proof paths (kill switch + split) ------------------------------------
export const PROOF_STEPS = [
  { id: "connect", label: "Connect tunnel, exit IP ≠ real IP (health check)" },
  { id: "dns", label: "DNS resolves inside tunnel (no ISP resolver leak)" },
  { id: "kill-tunnel", label: "Kill tunnel process: traffic stops, no real-IP leak" },
  { id: "sleep-wake", label: "Sleep/wake + Wi-Fi switch: no leak window observed" },
  { id: "ipv6", label: "IPv6 either tunneled or blocked (no v6 leak)" },
  { id: "restore", label: "Disconnect restores normal traffic + system proxy" },
] as const;
export function proofVerdict(measured: Record<string, boolean>) {
  const missing = PROOF_STEPS.filter(s => measured[s.id] !== true).map(s => s.id);
  return { verdict: missing.length === 0 ? "PASS" : "NOT PROVEN", missing,
    note: missing.length === 0
      ? "All 6 measured on Windows. Re-run after engine/Windows updates."
      : "Unmeasured = not passed. Kill switch stays experimental/opt-in until PASS." };
}
export function splitEnforcementPlan(rules: { app: string; mode: string }[], proofPass: boolean) {
  return { enforced: proofPass, staged: rules.length,
    plan: rules.map(r => `${r.mode.toUpperCase()} ${r.app.split("\\").pop()}: WFP ALE app-id filter`),
    note: proofPass ? "Proof PASS: enforcement may be enabled with consent."
      : "Staged only — WFP enforcement blocked until kill-switch proof PASS on this PC." };
}

// ---- TUN full-device plan (license-safe) ----------------------------------
export const TUN_ENGINES = [
  { id: "wintun-own", label: "WinTun + Wicked service routing (WireGuard/VpnHood)", license: "WinTun prebuilt, signed driver",
    bundled: true, note: "Already the full-device path for WireGuard/VpnHood tunnels." },
  { id: "hev", label: "hev-socks5-tunnel (proxy → TUN)", license: "MIT", bundled: false,
    note: "License-safe candidate to bundle later (needs CI workflow paste + hash pin). Export config today." },
  { id: "sing-box", label: "sing-box TUN", license: "GPL-3.0", bundled: false,
    note: "Not bundled in sellable app without GPL compliance/lawyer review. Config export only." },
  { id: "tun2socks", label: "tun2socks (xjasonlyu)", license: "GPL-3.0", bundled: false,
    note: "Guide/export only, same GPL reason." },
] as const;
export function tunRoutePlan(serverIp: string, dns = "10.8.0.1") {
  if (!IPV4_RE.test(serverIp) || serverIp.split(".").some(o => Number(o) > 255))
    return { ok: false as const, error: "Server public IPv4 required for bypass route." };
  if (!IPV4_RE.test(dns)) return { ok: false as const, error: "DNS IPv4 required." };
  return { ok: true as const, routes: [
    `${serverIp}/32 via physical gateway (bypass, prevents loop)`,
    "0.0.0.0/1 + 128.0.0.0/1 via TUN (full-device without deleting default)",
    `DNS ${dns} via TUN only`, "IPv6: tunnel it or block it — never leak"],
    note: "Plan only until a TUN engine is bundled + proof PASS. Proxy alone is not full-device." };
}

// ---- obfuscation transports ------------------------------------------------
export function buildWgOverWs(server: string, localUdp = 51820) {
  if (!/^wss:\/\/[a-z0-9.-]+(:\d+)?(\/\S*)?$/i.test(server ?? ""))
    return { ok: false as const, error: "Server must be wss:// (plain ws refused)." };
  if (!Number.isInteger(localUdp) || localUdp < 1024 || localUdp > 65535)
    return { ok: false as const, error: "Local UDP port 1024–65535." };
  return { ok: true as const,
    command: `wstunnel client -L udp:${localUdp}:127.0.0.1:${localUdp}?timeout_sec=0 ${server}`,
    note: "Point WireGuard endpoint at 127.0.0.1:" + localUdp + ". Your wstunnel server only; slower, for UDP-blocked networks." };
}
export function validateAmneziaParams(p: Record<string, number>) {
  const ranges: Record<string, [number, number]> = { Jc: [1, 128], Jmin: [1, 1280], Jmax: [1, 1280],
    S1: [0, 1132], S2: [0, 1188], H1: [5, 2147483647], H2: [5, 2147483647], H3: [5, 2147483647], H4: [5, 2147483647] };
  for (const [k, v] of Object.entries(p)) {
    const r = ranges[k]; if (!r) return { ok: false as const, error: `Unknown AmneziaWG param ${k}.` };
    if (!Number.isInteger(v) || v < r[0] || v > r[1]) return { ok: false as const, error: `${k} must be ${r[0]}–${r[1]}.` };
  }
  if (p.Jmin !== undefined && p.Jmax !== undefined && p.Jmin > p.Jmax)
    return { ok: false as const, error: "Jmin must be ≤ Jmax." };
  const hs = [p.H1, p.H2, p.H3, p.H4].filter(v => v !== undefined);
  if (new Set(hs).size !== hs.length) return { ok: false as const, error: "H1–H4 must all differ." };
  return { ok: true as const, note: "Params must match your AmneziaWG server exactly or handshake fails." };
}
export function buildTorPluggable(kind: "snowflake" | "webtunnel", bridgeLine = "") {
  if (kind === "snowflake") return { ok: true as const, torrc: [
    "UseBridges 1", "ClientTransportPlugin snowflake exec snowflake-client", "Bridge snowflake 192.0.2.3:80"],
    note: "Needs snowflake-client binary (guide; not bundled yet). For censored networks." };
  if (!/^Bridge webtunnel \S+ \S+ url=https:\/\/\S+/.test(bridgeLine))
    return { ok: false as const, error: "Paste a full official WebTunnel bridge line (url=https://…)." };
  return { ok: true as const, torrc: ["UseBridges 1",
    "ClientTransportPlugin webtunnel exec lyrebird", bridgeLine],
    note: "Bridge lines are personal — never share/commit yours." };
}
export const OBFUSCATION = [
  { id: "wg-ws", label: "WireGuard over WebSocket (wstunnel, wired)", wired: true },
  { id: "amneziawg", label: "AmneziaWG junk packets (wired engine)", wired: true },
  { id: "reality", label: "Xray VLESS+REALITY (wired engine)", wired: true },
  { id: "ss-plugin", label: "Shadowsocks + simple-obfs/v2ray-plugin (guide)", wired: false },
  { id: "snowflake", label: "Tor Snowflake/WebTunnel (config builder)", wired: false },
  { id: "masque", label: "WARP MASQUE/QUIC (official client)", wired: false },
] as const;

// ---- gaming benchmark vs Mullvad ------------------------------------------
export interface BenchRun { pingMs: number; jitterMs: number; lossPct: number; downMbps: number }
const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2; };
export function benchmarkVerdict(wicked: BenchRun[], mullvad: BenchRun[], killSwitchPass: boolean) {
  const valid = (r: BenchRun) => [r.pingMs, r.jitterMs, r.lossPct, r.downMbps].every(v => Number.isFinite(v) && v >= 0);
  if (wicked.length < 3 || mullvad.length < 3 || ![...wicked, ...mullvad].every(valid))
    return { verdict: "KEEP MULLVAD", reason: "Need 3+ measured runs each side. Unmeasured = keep paying $5/mo." };
  const w = { ping: median(wicked.map(r => r.pingMs)), jitter: median(wicked.map(r => r.jitterMs)),
    loss: median(wicked.map(r => r.lossPct)), down: median(wicked.map(r => r.downMbps)) };
  const m = { ping: median(mullvad.map(r => r.pingMs)), jitter: median(mullvad.map(r => r.jitterMs)),
    loss: median(mullvad.map(r => r.lossPct)), down: median(mullvad.map(r => r.downMbps)) };
  const wins = [w.ping <= m.ping + 5, w.jitter <= m.jitter + 2, w.loss <= m.loss + 0.5, w.down >= m.down * 0.8]
    .filter(Boolean).length;
  if (wins >= 3 && killSwitchPass)
    return { verdict: "WICKED READY TO REPLACE", wicked: w, mullvad: m,
      reason: `Median wins/ties ${wins}/4 + kill-switch PASS. Still keep Mullvad one billing cycle as backup.` };
  return { verdict: "KEEP MULLVAD", wicked: w, mullvad: m,
    reason: killSwitchPass ? `Only ${wins}/4 median wins/ties.` : "Kill-switch proof not PASS yet, regardless of speed." };
}

// ---- port forwarding + dedicated IP ---------------------------------------
export const PLAN_PORTS: Record<string, number> = { free: 0, basic: 1, pro: 5 };
export function validatePortForward(plan: string, requested: number[], existing: number[] = []) {
  const max = PLAN_PORTS[plan]; if (max === undefined) return { ok: false as const, error: "Plan free|basic|pro." };
  if (requested.length + existing.length > max)
    return { ok: false as const, error: `${plan} allows ${max} forwarded port(s).` };
  for (const p of requested)
    if (!Number.isInteger(p) || p < 40000 || p > 60999)
      return { ok: false as const, error: "Ports must be 40000–60999 (assigned range)." };
  if (new Set([...requested, ...existing]).size !== requested.length + existing.length)
    return { ok: false as const, error: "Duplicate port." };
  return { ok: true as const, natSync: requested.map(p => ({ action: "add", port: p, proto: "tcp+udp" })),
    note: "Live only on your own server with NAT sync running; deny/revoke removes forwards." };
}
export function dedicatedIpToken(serverId: string, slot: number) {
  if (!/^[a-z0-9-]{2,40}$/i.test(serverId ?? "") || !Number.isInteger(slot) || slot < 1 || slot > 10000)
    return { ok: false as const, error: "Server id + slot 1–10000 required." };
  return { ok: true as const, label: `dedicated:${serverId}#${slot}`,
    note: "Token shown once in Admin; store hash only. Dedicated IP needs a real server IP pool — none live yet." };
}

// ---- category routing ------------------------------------------------------
export const CATEGORY_ROUTES = [
  { id: "gaming", label: "Gaming", method: "WireGuard (own/nearest)", criteria: "Lowest measured ping/jitter; avoid Tor/proxy chains",
    rule: "Route game .exe via tunnel (split rule), voice/chat bypass if ping suffers" },
  { id: "streaming", label: "Streaming", method: "WireGuard/OpenVPN provider location", criteria: "Country match + down Mbps; free tiers often blocked by streamers — no unblock promise",
    rule: "Browser/app via system proxy or tunnel; check exit country first" },
  { id: "torrenting", label: "Torrenting", method: "WireGuard + port forward (own server)", criteria: "Port-forward + kill switch PASS required; respect provider rules (many free tiers ban P2P)",
    rule: "Bind torrent client to tunnel interface; never run without kill-switch proof" },
  { id: "privacy", label: "Max privacy", method: "Tor / multi-hop chain", criteria: "Exit IP + DNS verified; speed secondary",
    rule: "Tor SOCKS5 in apps or chain Tor→proxy; no account data" },
] as const;
export function categoryRoute(id: string) {
  const c = CATEGORY_ROUTES.find(x => x.id === id);
  return c ? { ok: true as const, route: c } : { ok: false as const, error: "Category gaming|streaming|torrenting|privacy." };
}

// ---- updater + signing -----------------------------------------------------
export function compareVersions(a: string, b: string) {
  const pa = a.split(".").map(Number), pb = b.split(".").map(Number);
  if ([...pa, ...pb].some(v => !Number.isInteger(v) || v < 0)) return { ok: false as const, error: "Versions like 0.5.8." };
  for (let i = 0; i < 3; i++) { const d = (pa[i] ?? 0) - (pb[i] ?? 0); if (d) return { ok: true as const, cmp: Math.sign(d) }; }
  return { ok: true as const, cmp: 0 };
}
export function updateDecision(current: string, latest: string, autoUpdate: boolean) {
  const c = compareVersions(latest, current);
  if (!c.ok) return c;
  return { ok: true as const, updateAvailable: c.cmp > 0, autoInstall: false,
    note: autoUpdate ? "Auto-check ON: notify only, never auto-install (unsigned build)."
      : "Auto-update OFF (default). Check manually in Settings." };
}
export const SIGNING_CHECKLIST = [
  { id: "azure", label: "Azure Trusted Signing (~$10/mo class, cheapest legit route)", done: false },
  { id: "identity", label: "Identity validation (individual/org) completed", done: false },
  { id: "ci", label: "CI signs EXE+installer, timestamped, hash verified in release notes", done: false },
  { id: "smartscreen", label: "SmartScreen reputation builds over downloads — no instant fix promise", done: false },
  { id: "today", label: "Today: unsigned — More info → Run anyway; verify artifact from official Actions run only", done: true },
] as const;

// ---- more free / trial providers research (own-use, warnings) -------------
export const MORE_PROVIDERS = [
  { id: "avira", label: "Avira Phantom VPN Free", kind: "free-capped", limits: "Free monthly cap (check official page); official app only",
    url: "https://www.avira.com/en/free-vpn", warning: "Account upsells; not a Wicked location." },
  { id: "kaspersky", label: "Kaspersky VPN Free", kind: "free-capped", limits: "Daily data cap, auto location (check official page)",
    url: "https://www.kaspersky.com/vpn-secure-connection", warning: "Security-suite vendor; read privacy policy." },
  { id: "bitdefender", label: "Bitdefender VPN Free", kind: "free-capped", limits: "Daily cap bundled with antivirus (check official page)",
    url: "https://www.bitdefender.com/solutions/vpn.html", warning: "Auto location only on free." },
  { id: "opera", label: "Opera built-in proxy (\"VPN\")", kind: "browser-only", limits: "Browser traffic only, few regions",
    url: "https://www.opera.com/features/free-vpn", warning: "Proxy, not full-device VPN; browser vendor sees metadata." },
  { id: "betternet", label: "Betternet Free", kind: "free-ads", limits: "Free with ads (check official page)",
    url: "https://www.betternet.co/", warning: "Ad-supported free VPNs monetize somehow — audit before trusting." },
  { id: "touchvpn", label: "Touch VPN Free", kind: "free-ads", limits: "Free tier with limits (check official page)",
    url: "https://touchvpn.net/", warning: "Same ad-supported caution; never default route." },
  { id: "mozilla", label: "Mozilla VPN", kind: "paid-trial", limits: "Paid (WireGuard, Mullvad network); money-back window per official page",
    url: "https://www.mozilla.org/products/vpn/", warning: "Not free; listed so trials aren't mistaken for free tiers." },
  { id: "ivpn", label: "IVPN", kind: "paid-trial", limits: "Paid, short trial per official page; no email signup option",
    url: "https://www.ivpn.net/", warning: "Not free long-term." },
  { id: "mullvad-browser", label: "Mullvad Browser + Tor", kind: "free-browser", limits: "Free browser; pair with Tor/Wicked tunnel",
    url: "https://mullvad.net/browser", warning: "Browser hardening, not a VPN by itself." },
  { id: "google-one-vpn", label: "Google One VPN", kind: "discontinued", limits: "Discontinued 2024 — do not chase",
    url: "https://support.google.com/googleone/answer/7585860", warning: "Dead service; ignore old guides." },
] as const;
