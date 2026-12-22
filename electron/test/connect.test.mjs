import test from "node:test"; import assert from "node:assert";
import { readFileSync } from "node:fs";
import { connectAction, FREE_CONNECT_OPTIONS } from "../../src/lib/connect.ts";
test("connect never dead: no/sample selection opens free chooser", () => {
  assert.equal(connectAction({ connected: false, transitioning: false, busy: false, selectedSample: null }), "free-chooser");
  assert.equal(connectAction({ connected: false, transitioning: false, busy: false, selectedSample: true }), "free-chooser");
  assert.equal(connectAction({ connected: false, transitioning: false, busy: false, selectedSample: false }), "connect-real");
  assert.equal(connectAction({ connected: true, transitioning: false, busy: false, selectedSample: null }), "disconnect");
  assert.equal(connectAction({ connected: false, transitioning: true, busy: false, selectedSample: false }), "working");
});
test("free options cover import, home, tor; App wires chooser, no disabled sample block", () => {
  assert.deepEqual(FREE_CONNECT_OPTIONS.map(o => o.id), ["import", "home", "tor"]); // v0.5.2 core trio; v0.5.3 catalog in freetunnels.test
  const app = readFileSync(new URL("../../src/app/App.tsx", import.meta.url), "utf8");
  assert.ok(app.includes("SimpleConnectPanel") && app.includes("simpleConnectAction")); // v0.5.9 simple sheet; full catalog advanced-only
  assert.ok(!app.includes("(!connected&&!selected)"), "old dead-button disable must stay gone");
  const panel = readFileSync(new URL("../../src/app/FreeConnectPanel.tsx", import.meta.url), "utf8");
  assert.ok(panel.includes("FREE_TUNNELS") && panel.includes("torStart") && panel.includes("validateImport"));
});
