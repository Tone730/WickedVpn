import test from "node:test"; import assert from "node:assert";
import { readFileSync } from "node:fs";
import { OWN_REGION_PINS, bandwidthBudget, buildDnsBlocklist, buildTorChain,
  buildXrayChain, exportProfiles, importProfiles, killSwitchProof,
  recoveryState, scheduleDue, validateSplitRules, validateSystemProxy }
  from "../../src/lib/methods5.ts";

test("system proxy: local ports only", () => {
  assert.ok(validateSystemProxy(1080, "socks5").ok);
  assert.ok(!validateSystemProxy(8080, "socks5").ok);
  assert.ok(!validateSystemProxy(1080, "ftp").ok);
});
test("split rules: exe paths, modes, dupes", () => {
  assert.ok(validateSplitRules([{ app: "C:\\Apps\\game.exe", mode: "bypass" }]).ok);
  assert.ok(!validateSplitRules([{ app: "game.exe", mode: "bypass" }]).ok);
  assert.ok(!validateSplitRules([{ app: "C:\\a.exe", mode: "x" }]).ok);
});
test("chains + profiles secrets stripped", () => {
  assert.ok(buildTorChain(1080).ok && !buildTorChain(9999).ok);
  assert.ok(buildXrayChain("a", "b").ok && !buildXrayChain("a", "a").ok);
  const e = exportProfiles([{ name: "H", kind: "wg", password: "secret123" }]);
  assert.ok(!e.json.includes("secret123"));
  assert.equal(importProfiles(e.json).profiles.length, 1);
  assert.ok(!importProfiles("{}").ok);
});
test("schedule OFF default, budget, dns, proof, recovery", () => {
  const now = new Date("2026-12-22T10:00:00");
  assert.equal(scheduleDue(false, "09:00", now, ""), false);
  assert.equal(scheduleDue(true, "09:00", now, ""), true);
  assert.equal(scheduleDue(true, "09:00", now, "2026-12-22"), false);
  assert.ok(bandwidthBudget(999_000_000, 10, 60).over);
  assert.equal(buildDnsBlocklist(["ads.example.com", "bad domain"]).count, 1);
  assert.equal(killSwitchProof({}).verdict, "NOT PROVEN");
  assert.equal(recoveryState({ wasConnected: true }).action, "offer-reconnect");
  assert.equal(OWN_REGION_PINS.length, 8);
});
test("wiring: IPC handlers + panel mounted + version", () => {
  const main = readFileSync(new URL("../main.cjs", import.meta.url), "utf8");
  const pipe = readFileSync(new URL("../../service/Wicked.Core/Ipc/WickedPipeServer.cs", import.meta.url), "utf8");
  const app = readFileSync(new URL("../../src/app/App.tsx", import.meta.url), "utf8");
  assert.ok(main.includes("wicked:system-proxy") && main.includes("wicked:split-apply"));
  assert.ok(pipe.includes('"system-proxy"') && pipe.includes('"split-apply"'));
  assert.ok(app.includes("Methods5Panel") && app.includes("v0.8.10"));
});
