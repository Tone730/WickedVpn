// v0.4.6: every remaining gap that can be closed in code.
// Kill-switch experimental opt-in (OFF default), install-proof diagnostics
// export (redacted), benchmark automation scoring, backend deploy +
// first-server provisioning plan generation. Real-world proof (John's PC,
// a real server, accounts) is still required and labeled as such.

export const GAPS_VERSION = "0.4.6";

// --- Kill switch: explicit opt-in only, never silent-on ---
export function checkKillSwitchOptIn(enabled: boolean, consent: boolean, recoveryUnderstood: boolean) {
  if (!enabled) return { ok: true, useKillSwitch: false, note: "Kill switch off (default). If the tunnel drops, traffic may leak on your real IP." };
  if (!consent) return { ok: false, useKillSwitch: false, error: "Tick the experimental kill-switch consent first." };
  if (!recoveryUnderstood) return { ok: false, useKillSwitch: false, error: "Confirm you know the recovery button removes the block policy if anything goes wrong." };
  return { ok: true, useKillSwitch: true, note: "Experimental WFP kill switch will install before the tunnel, verify read-back + handshake, and block non-tunnel traffic. Unproven on your PC until the proof harness passes." };
}
export const KILL_SWITCH_RECOVERY = "If traffic is blocked after a failed connect: Settings → Gaps → Remove kill-switch policy (or Disconnect). That deletes only Wicked-owned WFP filters and verifies they are gone.";

// --- Install-proof diagnostics export (redacted, shareable) ---
const SECRET_RE = /(PrivateKey|PresharedKey|password|token|secret)\s*[=:]\s*\S+/gi;
const KEY_RE = /\b[A-Za-z0-9+/]{43}=\b/g;
const ACCT_RE = /\b\d{4}[\s-]?\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/g;
const IPV4_RE = /\b(?:\d{1,3}\.){3}\d{1,3}\b/g;
export function redactDiagnostics(text: string): string {
  return String(text ?? "")
    .replace(SECRET_RE, "$1=[redacted]")
    .replace(KEY_RE, "[key-redacted]")
    .replace(ACCT_RE, "[account-redacted]")
    .replace(IPV4_RE, (ip) => ip.startsWith("10.") || ip.startsWith("127.") || ip.startsWith("192.168.") ? ip : "[ip-redacted]");
}
export type DiagInput = {
  version?: string; platform?: string; phase?: string; killSwitchActive?: boolean;
  handshakeAgeSec?: number | null; rxBytes?: number | null; txBytes?: number | null;
  ipBefore?: string | null; ipAfter?: string | null; ipMoved?: boolean | null;
  engines?: string | null; backendHealth?: string | null; notes?: string;
};
export function buildDiagnostics(d: DiagInput, at = new Date().toISOString()): string {
  const proof = {
    rendered: true, // export only exists if the UI rendered and user tapped it
    connected: d.phase === "connected",
    handshake: typeof d.handshakeAgeSec === "number" && d.handshakeAgeSec >= 0 && d.handshakeAgeSec <= 180,
    ipMoved: d.ipMoved === true,
    killSwitchActive: d.killSwitchActive === true,
  };
  const verdict = proof.connected && proof.handshake && proof.ipMoved
    ? "INSTALL PROOF PASS (render + handshake + IP moved)"
    : "INSTALL PROOF INCOMPLETE — " + [
        proof.connected ? null : "not connected",
        proof.handshake ? null : "no fresh handshake",
        proof.ipMoved ? null : "IP move not verified",
      ].filter(Boolean).join(", ");
  return redactDiagnostics(JSON.stringify({
    app: "WickedVpn", kind: "install-proof-diagnostics", version: d.version ?? GAPS_VERSION, at,
    platform: d.platform ?? "unknown", phase: d.phase ?? "unknown", proof, verdict,
    handshakeAgeSec: d.handshakeAgeSec ?? null, rxBytes: d.rxBytes ?? null, txBytes: d.txBytes ?? null,
    ipBefore: d.ipBefore ?? null, ipAfter: d.ipAfter ?? null,
    engines: d.engines ?? null, backendHealth: d.backendHealth ?? null, notes: d.notes ?? "",
    privacy: "IPs/account/keys redacted. No traffic/DNS logs exist to include.",
  }, null, 2));
}

// --- Benchmark automation (vs Mullvad $5/mo bar) ---
export function median(xs: number[]): number | null {
  const v = xs.filter(x => Number.isFinite(x) && x >= 0).sort((a, b) => a - b);
  if (!v.length) return null;
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}
export type BenchInput = {
  latencyMs?: number[]; downloadMbps?: number | null; uploadMbps?: number | null;
  baselineMbps?: number | null; ipHidden?: boolean | null; dnsLeak?: boolean | null;
  reconnectSec?: number | null; killSwitchProven?: boolean | null; locations?: number | null;
};
export function scoreBenchmark(b: BenchInput) {
  const lat = median(b.latencyMs ?? []);
  const rows = [
    { id: "latency", label: "Latency", value: lat === null ? "no samples" : `${Math.round(lat)} ms median`, pass: lat === null ? null : lat <= 80 },
    { id: "speed", label: "Download speed", value: b.downloadMbps == null ? "not measured" : `${b.downloadMbps} Mbps`, pass: b.downloadMbps == null ? null : b.baselineMbps ? b.downloadMbps >= b.baselineMbps * 0.7 : b.downloadMbps >= 25 },
    { id: "ip", label: "IP hidden", value: b.ipHidden == null ? "unproven" : b.ipHidden ? "changed" : "SAME IP", pass: b.ipHidden ?? null },
    { id: "dns", label: "DNS leak", value: b.dnsLeak == null ? "unproven" : b.dnsLeak ? "LEAK" : "clean", pass: b.dnsLeak == null ? null : !b.dnsLeak },
    { id: "reconnect", label: "Reconnect", value: b.reconnectSec == null ? "unproven" : `${b.reconnectSec}s`, pass: b.reconnectSec == null ? null : b.reconnectSec <= 15 },
    { id: "killswitch", label: "Kill switch proven", value: b.killSwitchProven ? "PASS" : "not proven", pass: b.killSwitchProven ?? null },
    { id: "locations", label: "Real locations", value: b.locations == null ? "unknown" : String(b.locations), pass: b.locations == null ? null : b.locations >= 1 },
  ];
  const failed = rows.filter(r => r.pass === false).map(r => r.id);
  const unknown = rows.filter(r => r.pass === null).map(r => r.id);
  const verdict = failed.length ? `KEEP MULLVAD — failed: ${failed.join(", ")}`
    : unknown.length ? `KEEP MULLVAD — unproven: ${unknown.join(", ")}`
    : "ALL ROWS PASS — cancelling Mullvad is now a fair call (your choice).";
  return { rows, failed, unknown, verdict, canCancelPaid: !failed.length && !unknown.length };
}

// --- Backend deploy + first-server provisioning plan ---
export function checkProvisionInput(host: string, domain: string, wgPort: number) {
  const h = String(host ?? "").trim(), d = String(domain ?? "").trim().toLowerCase();
  if (!/^[a-zA-Z0-9.-]{3,253}$/.test(h) || h.includes("..")) return { ok: false, error: "Enter the server public IP or hostname (no spaces, no scheme)." };
  if (d && !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(d)) return { ok: false, error: "Domain looks invalid (example: vpn.yourdomain.com) or leave blank." };
  if (!Number.isInteger(wgPort) || wgPort < 1024 || wgPort > 65535) return { ok: false, error: "WireGuard UDP port must be 1024–65535 (default 51820)." };
  return { ok: true, host: h, domain: d, wgPort };
}
export function provisionPlan(host: string, domain: string, wgPort = 51820): string {
  const c = checkProvisionInput(host, domain, wgPort);
  if (!c.ok) return `Cannot build plan: ${c.error}`;
  return [
    `# First Wicked server: ${c.host} (WireGuard UDP ${c.wgPort})`,
    `# 1. On the server (Ubuntu/Debian, root):`,
    `git clone https://github.com/Tone730/WickedVpn.git && cd WickedVpn`,
    `sudo bash server/deploy/provision-first-server.sh ${c.wgPort}`,
    `# 2. Open UDP ${c.wgPort} in the cloud firewall / router port-forward.`,
    c.domain ? `# 3. Point DNS ${c.domain} at ${c.host}, then enable HTTPS:` : `# 3. No domain yet: backend stays http://127.0.0.1:8080 behind SSH tunnel until you add one (Caddyfile.example).`,
    c.domain ? `sudo DOMAIN=${c.domain} bash server/deploy/enable-https.sh` : `#    (skip HTTPS step until a domain exists — never expose admin over plain HTTP)`,
    `# 4. Verify: bash server/deploy/verify-server.sh`,
    `# 5. In Admin panel: add server host=${c.host} port=${c.wgPort} with the WireGuard public key printed by verify, approve your account, connect, check IP pin moves.`,
    `# Honest: this needs a real server you control. No script creates a free location out of thin air.`,
  ].join("\n");
}
export const GAPS_REMAINING = [
  { id: "pc-proof", need: "Install + connect + IP-pin proof on John's PC (diagnostics export now built)", owner: "John's PC" },
  { id: "server", need: "First real server provisioned (scripts now built; needs host/VPS/home port-forward)", owner: "John + Muse" },
  { id: "backend-live", need: "Backend deployed with secrets + domain/TLS (deploy automation now built)", owner: "John secrets" },
  { id: "ks-proof", need: "Kill-switch proof harness PASS on Windows (experimental opt-in now wired, OFF default)", owner: "John's PC" },
  { id: "benchmark", need: "Benchmark automation PASS vs Mullvad before cancelling $5/mo", owner: "John's PC" },
  { id: "payments", need: "Stripe/PayPal accounts + checkout + test purchase", owner: "John" },
  { id: "lawyer-signing-audit", need: "Lawyer review, code-signing cert, independent audit", owner: "John / sales-funded" },
] as const;

const S = {
  title: ["Gaps closed in code (v0.4.6)", "Brechas cerradas en código (v0.4.6)"],
  ks: ["Experimental kill switch (opt-in)", "Kill switch experimental (opcional)"],
  diag: ["Install-proof diagnostics", "Diagnóstico de instalación"],
  bench: ["Benchmark automation", "Benchmark automático"],
  prov: ["First server + backend deploy", "Primer servidor + backend"],
} as const;
export const tGaps = (lang: string, k: keyof typeof S) => S[k][lang === "es" ? 1 : 0];
