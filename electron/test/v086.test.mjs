import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = p => readFileSync(new URL("../../" + p, import.meta.url), "utf8");

// v0.8.6: John asked auto-connect when PC starts + hide real IP behind
// a click so photos/screenshots don't expose it. CONNECT proven v0.8.3,
// DISCONNECT fix v0.8.5 — neither path may break.
test("toggles OFF by default, plain separate labels", () => {
  const app = read("src/app/App.tsx");
  assert.match(app, /autoConnect:false,launch:false,startMinimized:false,reconnect:false,notifications:false/);
  assert.match(app, /"Start with Windows","OFF by default\. Opens Wicked VPN when you sign in to Windows\. This alone does not connect\.","launch"/);
  assert.match(app, /"Auto-connect on app start","OFF by default\./);
  assert.match(app, /"Start minimized","OFF by default\./);
  assert.match(app, /autoConnect:raw\.autoConnect===true,launch:raw\.launch===true,startMinimized:raw\.startMinimized===true/);
});

test("auto-connect: once, main server only, manual stop suppresses, no sheet/config ask", () => {
  const lib = read("src/lib/ip-privacy.ts");
  assert.match(lib, /if \(!o\.enabled\) return \{ action: "skip"/);
  assert.match(lib, /if \(o\.manualStop\) return \{ action: "skip"/);
  assert.match(lib, /if \(o\.tried\) return \{ action: "skip"/);
  assert.match(lib, /if \(!o\.accountSaved\) return \{ action: "skip", reason: "Auto-connect needs one manual CONNECT first/);
  const app = read("src/app/App.tsx");
  assert.match(app, /autoConnectPlan\(\{enabled:settings\.autoConnect,phase,accountSaved,tried:autoConnectTried\.current,manualStop:manualStop\.current\}\)/);
  assert.match(app, /manualStop\.current=true;/);
  assert.match(app, /onDisconnected=\{\(\)=>\{autoConnectTried\.current=true;reconnectTried\.current=true;manualStop\.current=true;/);
  // automation-rules path also gated on saved account + manual stop
  assert.match(app, /if\(autoConnectTried\.current\|\|manualStop\.current\|\|phase!=="disconnected"\|\|!accountSaved\)return;/);
});

test("start with Windows: packaged path, --hidden only when minimized, uninstall cleanup", () => {
  const main = read("electron/main.cjs");
  assert.match(main, /app\.setLoginItemSettings\(\{ openAtLogin: enabled, openAsHidden: false,\s*\n\s*path: process\.execPath, args \}\)/);
  assert.match(main, /const args = enabled && startMinimized === true \? \["--hidden"\] : \[\];/);
  assert.match(main, /if \(process\.argv\.includes\("--hidden"\)\) win\.minimize\(\);/);
  assert.match(read("electron/preload.cjs"), /setLaunchOnStartup: \(enabled, startMinimized\)/);
  assert.match(read("build/installer.nsh"), /DeleteRegValue HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Run" "WICKED VPN"/);
});

test("maskIp never returns the full real IP", async () => {
  const ts = read("src/lib/ip-privacy.ts");
  assert.match(ts, /return `\$\{v4\[1\]\}\.•••\.•••\.\$\{v4\[4\]\}`;/);
  assert.doesNotMatch(ts, /return v;/);
  assert.match(ts, /export const REVEAL_MS = 15000;/);
  assert.match(ts, /export function exitIsRealIp/);
  assert.match(ts, /if \(!o\.connected\) return true;/);
});

test("real IP/location hidden by default in UI, click reveal + auto re-hide", () => {
  const masked = read("src/app/MaskedIp.tsx");
  assert.match(masked, /revealed \? ip : maskIp\(ip\)/);
  assert.match(masked, /timer\.current = window\.setTimeout\(\(\) => setRevealed\(false\), REVEAL_MS\)/);
  assert.match(masked, /location hidden/);
  const map = read("src/app/IpMapPanel.tsx");
  assert.match(map, /<MaskedIp ip=\{realBefore\.ip\}/);
  assert.match(map, /Real \(hidden\)/);
  assert.match(map, /REAL IP HIDDEN/);
  assert.doesNotMatch(map, /\$\{realBefore\.ip\} · \$\{realBefore\.city\}/);
  assert.match(map, /Copy exit IP/);
  assert.doesNotMatch(read("src/app/EnhancePanel.tsx"), /Public IP \$\{j\.ip\}/);
  assert.doesNotMatch(read("src/app/FreeConnectPanel.tsx"), /Before IP saved: \$\{info\.ip\}/);
  assert.match(read("src/app/HomeServerPanel.tsx"), /<MaskedIp ip=\{myIp\}\/>/);
  assert.doesNotMatch(read("src/lib/health.ts"), /did NOT move \(\$\{h\.afterIp\}\)/);
});

test("diagnostics never include real IP", () => {
  const extras = read("src/lib/vpn-extras.ts");
  assert.match(extras, /\[ip-redacted\]/);
  assert.match(extras, /no keys, IP addresses, account numbers or emails/);
  const lib = read("src/lib/ip-privacy.ts");
  assert.match(lib, /export function redactIpsInText/);
});

test("safe extras: network-return reconnect opt-in, session timer, version 0.8.6", () => {
  const lib = read("src/lib/ip-privacy.ts");
  assert.match(lib, /export function networkReturnPlan/);
  assert.match(lib, /o\.reconnectEnabled === true && !o\.manualStop && o\.wasConnected/);
  assert.match(lib, /export function formatSessionTime/);
  const app = read("src/app/App.tsx");
  assert.match(app, /window\.addEventListener\("online",onOnline\)/);
  assert.match(app, /Connected for/);
  assert.equal(JSON.parse(read("package.json")).version, "0.8.6");
  assert.match(read("src/lib/milestone.ts"), /RELEASE_LEDGER=\[\{v:"0\.8\.6",what:"Auto-connect \+ real-IP privacy/);
});

test("multi-user: two accounts get unique tunnel IPs, both peers kept, key rotation queues old key removal", async () => {
  const { createStore, createAccount, adminSetPlan, registerEnvServer,
    requestConnection, peerSyncPlan } = await import("../../server/backend/core.mjs");
  const store = createStore();
  registerEnvServer(store, { WICKED_SERVER_HOST: "74.208.225.26",
    WICKED_SERVER_WG_PUBLIC_KEY: "S".repeat(43) + "=" });
  const a = createAccount(store).accountNumber;
  const b = createAccount(store).accountNumber;
  adminSetPlan(store, a, "pro"); adminSetPlan(store, b, "pro");
  const ra = requestConnection(store, a, "dev-owner-1", { clientPublicKey: "A".repeat(43) + "=" });
  const rb = requestConnection(store, b, "dev-friend-1", { clientPublicKey: "B".repeat(43) + "=" });
  assert.equal(ra.ok, true, ra.error); assert.equal(rb.ok, true, rb.error);
  assert.notEqual(ra.tunnelIp, rb.tunnelIp, "tunnel IPs must be unique per user");
  let plan = peerSyncPlan(store, "wicked-1");
  assert.equal(plan.keepPeers.length, 2, "both users' peers applied, neither removed");
  assert.equal(new Set(plan.keepPeers.map(p => p.allowedIps)).size, 2);
  // Owner reconnects with a fresh keypair: same IP, old key queued for
  // removal, friend's peer untouched.
  const ra2 = requestConnection(store, a, "dev-owner-1", { clientPublicKey: "C".repeat(43) + "=" });
  assert.equal(ra2.ok, true, ra2.error);
  assert.equal(ra2.tunnelIp, ra.tunnelIp);
  plan = peerSyncPlan(store, "wicked-1");
  assert.equal(plan.keepPeers.length, 2);
  assert.ok(plan.keepPeers.some(p => p.publicKey === "B".repeat(43) + "="), "friend peer still kept");
  assert.ok(plan.remove.some(p => p.publicKey === "A".repeat(43) + "="), "replaced owner key removed");
  const sh = read("server/wireguard/peer-sync.sh");
  assert.match(sh, /skipping invalid keepPeers entry/);
  assert.match(sh, /pruned stale peer not in backend plan/);
  assert.match(sh, /if \(keepPeers\.length > 0\)/);
  assert.match(read("src/app/App.tsx"), /Wicked VPN v0\.8\.6/);
});
