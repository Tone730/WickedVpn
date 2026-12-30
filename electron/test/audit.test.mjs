import test from "node:test"; import assert from "node:assert";
import { readFileSync } from "node:fs";
import { CODE_COMPLETE, REAL_WORLD_BLOCKERS, STALE_COPY_REMOVED, auditSummary, V051 } from "../../src/lib/audit.ts";
const app = readFileSync("src/app/App.tsx", "utf8");
test("audit verdict honest: code-complete beta, blockers named", () => {
  assert.equal(V051, "0.5.1");
  assert.ok(CODE_COMPLETE.length >= 8 && REAL_WORLD_BLOCKERS.length >= 6);
  const s = auditSummary();
  assert.ok(s.verdict.includes("CODE-COMPLETE BETA") && s.verdict.includes("not launchable"));
  assert.ok(s.note.includes("Keep Mullvad"));
  assert.ok(REAL_WORLD_BLOCKERS.some(x => x.includes("John's PC")));
  assert.ok(REAL_WORLD_BLOCKERS.some(x => x.includes("First real server")));
});
test("stale copy that contradicted shipped features stays gone", () => {
  for (const phrase of STALE_COPY_REMOVED) assert.ok(!app.includes(phrase), phrase);
  assert.ok(app.includes("<AuditPanel") && app.includes("0.8.10"));
});
test("launch-on-startup wired end to end, OFF by default", () => {
  assert.ok(app.includes("setLaunchOnStartup") && app.includes("launch:false"));
  assert.ok(readFileSync("electron/main.cjs", "utf8").includes("setLoginItemSettings"));
  assert.ok(readFileSync("electron/preload.cjs", "utf8").includes("wicked:set-launch-on-startup"));
  assert.ok(readFileSync("src/types/desktop.d.ts", "utf8").includes("setLaunchOnStartup"));
});
test("settings backup uses the real preferences key and import applies", () => {
  const panel = readFileSync("src/app/MilestonePanel.tsx", "utf8");
  assert.ok(panel.includes('getItem("wicked.preferences")'));
  assert.ok(panel.includes('setItem("wicked.preferences"'));
  assert.ok(!panel.includes("wicked-settings"));
});
test("version consistent", () => {
  assert.equal(JSON.parse(readFileSync("package.json", "utf8")).version, "0.8.10");
  assert.ok(readFileSync("server/backend/core.mjs", "utf8").includes('version: "0.8.10"'));
});
