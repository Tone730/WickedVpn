import test from "node:test"; import assert from "node:assert";
import { readFileSync } from "node:fs";
import { checkKillSwitchOptIn, buildDiagnostics, redactDiagnostics, scoreBenchmark, median, provisionPlan, checkProvisionInput } from "../../src/lib/gaps.ts";

test("kill switch: OFF default, consent+recovery required to opt in", () => {
  assert.equal(checkKillSwitchOptIn(false, false, false).useKillSwitch, false);
  assert.equal(checkKillSwitchOptIn(true, false, true).ok, false);
  assert.equal(checkKillSwitchOptIn(true, true, false).ok, false);
  assert.equal(checkKillSwitchOptIn(true, true, true).useKillSwitch, true);
});
test("diagnostics: redacts secrets/IPs/account, verdict honest", () => {
  const out = buildDiagnostics({ phase: "connected", handshakeAgeSec: 5, ipMoved: true, ipBefore: "203.0.113.9", notes: "PrivateKey = abc123 1234 5678 9012 3456" });
  assert.ok(out.includes("INSTALL PROOF PASS")); assert.ok(!out.includes("203.0.113.9")); assert.ok(!out.includes("abc123"));
  assert.ok(buildDiagnostics({ phase: "disconnected" }).includes("INCOMPLETE"));
  assert.ok(redactDiagnostics("10.8.0.2").includes("10.8.0.2"));
});
test("benchmark: no data never passes, all-pass can cancel", () => {
  assert.equal(scoreBenchmark({}).canCancelPaid, false);
  assert.equal(median([10, 30, 20]), 20);
  const good = scoreBenchmark({ latencyMs: [20, 25], downloadMbps: 100, baselineMbps: 110, ipHidden: true, dnsLeak: false, reconnectSec: 5, killSwitchProven: true, locations: 3 });
  assert.equal(good.canCancelPaid, true, good.verdict);
  assert.equal(scoreBenchmark({ ...good, ipHidden: false }).canCancelPaid, false);
});
test("provision plan: validated, honest", () => {
  assert.equal(checkProvisionInput("bad host!", "", 51820).ok, false);
  assert.equal(checkProvisionInput("203.0.113.5", "vpn.example.com", 80).ok, false);
  const p = provisionPlan("203.0.113.5", "vpn.example.com");
  assert.ok(p.includes("provision-first-server.sh")); assert.ok(p.includes("enable-https.sh")); assert.ok(p.includes("No script creates a free location"));
});
test("wiring: C# opt-in + recovery IPC + electron + scripts present", () => {
  const eng = readFileSync("service/Wicked.Core/Engine/WireGuardTunnelEngine.cs", "utf8");
  assert.ok(eng.includes("EnableKillSwitch")); assert.ok(eng.includes("RemoveKillSwitchAsync")); assert.ok(eng.includes("KillSwitchActive: useKillSwitch"));
  const wfp = readFileSync("service/Wicked.Core/Engine/WfpKillSwitch.cs", "utf8");
  assert.ok(wfp.includes("experimentalOptIn"));
  const ipc = readFileSync("service/Wicked.Core/Ipc/WickedPipeServer.cs", "utf8");
  assert.ok(ipc.includes("kill-switch-remove"));
  assert.ok(readFileSync("electron/preload.cjs", "utf8").includes("killSwitchRemove"));
  for (const s of ["provision-first-server.sh", "verify-server.sh", "deploy-backend.sh", "enable-https.sh"])
    assert.ok(readFileSync(`server/deploy/${s}`, "utf8").includes("set -"), s);
});
