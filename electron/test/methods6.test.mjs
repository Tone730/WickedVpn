import test from "node:test"; import assert from "node:assert";
import { readFileSync } from "node:fs";
import { MORE_PROVIDERS, SERVER_ROUTES, benchmarkVerdict, buildTorPluggable,
  buildWgOverWs, categoryRoute, dedicatedIpToken, proofVerdict,
  splitEnforcementPlan, tunRoutePlan, updateDecision, validateAmneziaParams,
  validateBackendEnv, validateDirectoryServer, validatePortForward,
  wizardProgress } from "../../src/lib/methods6.ts";

test("first-server wizard: routes, progress, never live by checklist", () => {
  assert.equal(SERVER_ROUTES.length, 5);
  const w = wizardProgress("oracle", [0, 1]);
  assert.ok(w.ok && w.percent === 50 && w.live === false && w.nextStep.length > 0);
  assert.ok(SERVER_ROUTES.find(r => r.id === "oracle").card.includes("Card required"));
  assert.ok(SERVER_ROUTES.find(r => r.id === "home").card.includes("No card"));
  assert.ok(!wizardProgress("nope", []).ok);
});
test("directory server: public only, disabled until verified", () => {
  const ok = validateDirectoryServer({ name: "US 1", host: "203.0.113.10", port: 51820,
    city: "New York", country: "US", protocol: "wireguard" });
  assert.ok(ok.ok && ok.payload.enabled === false);
  assert.ok(!validateDirectoryServer({ name: "x", host: "192.168.1.5", port: 51820,
    city: "A", country: "US", protocol: "wireguard" }).ok);
  assert.ok(!validateDirectoryServer({ name: "US 1", host: "vpn.example.com", port: 99999,
    city: "A", country: "US", protocol: "wireguard" }).ok);
});
test("backend env + proof never passes unmeasured", () => {
  assert.ok(validateBackendEnv({ ADMIN_TOKEN: "x".repeat(32), DATA_FILE: "/d.json" }).ok);
  assert.ok(!validateBackendEnv({ ADMIN_TOKEN: "short" }).ok);
  assert.equal(proofVerdict({}).verdict, "NOT PROVEN");
  assert.equal(proofVerdict({ connect: true, dns: true, "kill-tunnel": true,
    "sleep-wake": true, ipv6: true, restore: true }).verdict, "PASS");
  assert.equal(splitEnforcementPlan([{ app: "C:\\a.exe", mode: "bypass" }], false).enforced, false);
});
test("tun plan + obfuscation builders refuse insecure", () => {
  assert.ok(tunRoutePlan("203.0.113.10").ok && !tunRoutePlan("999.1.1.1").ok);
  assert.ok(buildWgOverWs("wss://vpn.example.com").ok);
  assert.ok(!buildWgOverWs("ws://vpn.example.com").ok);
  assert.ok(validateAmneziaParams({ Jc: 4, Jmin: 40, Jmax: 70, H1: 1 + 100, H2: 200 }).ok);
  assert.ok(!validateAmneziaParams({ Jmin: 90, Jmax: 10 }).ok);
  assert.ok(buildTorPluggable("snowflake").ok);
  assert.ok(!buildTorPluggable("webtunnel", "garbage").ok);
});
test("benchmark keeps Mullvad unless beaten + proof", () => {
  const run = { pingMs: 20, jitterMs: 2, lossPct: 0, downMbps: 300 };
  const slow = { pingMs: 60, jitterMs: 10, lossPct: 2, downMbps: 100 };
  assert.equal(benchmarkVerdict([], [], true).verdict, "KEEP MULLVAD");
  assert.equal(benchmarkVerdict([run, run, run], [slow, slow, slow], false).verdict, "KEEP MULLVAD");
  assert.equal(benchmarkVerdict([run, run, run], [slow, slow, slow], true).verdict, "WICKED READY TO REPLACE");
});
test("port-forward, dedicated IP, categories, updater, providers", () => {
  assert.ok(validatePortForward("pro", [40001, 40002]).ok);
  assert.ok(!validatePortForward("free", [40001]).ok);
  assert.ok(!validatePortForward("pro", [80]).ok);
  assert.ok(dedicatedIpToken("us-1", 3).ok && !dedicatedIpToken("", 0).ok);
  assert.ok(categoryRoute("gaming").ok && !categoryRoute("x").ok);
  assert.equal(updateDecision("0.5.8", "0.5.9", true).autoInstall, false);
  assert.ok(MORE_PROVIDERS.length >= 10);
  assert.ok(MORE_PROVIDERS.every(p => p.url.startsWith("https://") && p.warning.length > 0));
});
test("wiring: panel mounted + version 0.6.1", () => {
  const app = readFileSync(new URL("../../src/app/App.tsx", import.meta.url), "utf8");
  assert.ok(app.includes("Methods6Panel"));
  const pkg = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8"));
  assert.equal(pkg.version, "0.8.10");
});
