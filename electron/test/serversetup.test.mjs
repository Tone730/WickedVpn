import test from "node:test"; import assert from "node:assert";
import { readFileSync, existsSync } from "node:fs";
import { ORIGINAL_VPNHOOD_AUDIT, PROOF_2026_12_22, SETUP_ROUTES, setupRoute }
  from "../../src/lib/serversetup.ts";

test("every server route present with steps+command+connect outcome", () => {
  const ids = SETUP_ROUTES.map(r => r.id);
  for (const id of ["free-import", "tor-warp", "home-windows", "vpnhood-home",
    "oracle", "vps", "own-proxy", "backend-replit"]) assert.ok(ids.includes(id), id);
  for (const r of SETUP_ROUTES) {
    assert.ok(r.steps.length >= 3 && r.command.length > 0 && r.thenConnect.length > 0, r.id);
  }
  assert.ok(setupRoute("oracle").route.needs.includes("Card"));
  assert.ok(setupRoute("home-windows").route.cost.includes("no card"));
  assert.ok(setupRoute("backend-replit").route.steps.join(" ").includes("cannot host UDP"));
  assert.ok(!setupRoute("nope").ok);
});
test("proof + original VpnHood audit recorded honestly", () => {
  const text = PROOF_2026_12_22.map(p => p.what + p.result).join(" ");
  assert.ok(text.includes("Server is ready") && text.includes("PASS"));
  assert.ok(text.includes("Operation not permitted"));
  assert.ok(ORIGINAL_VPNHOOD_AUDIT.missing.includes("Kill-switch gate OFF"));
});
test("setup scripts exist and own-proxy really installs", () => {
  const root = new URL("../../", import.meta.url);
  for (const f of ["server/home-windows/Setup-WickedHomeServer.ps1",
    "server/vpnhood/Setup-VpnHoodServer.ps1", "docs/SERVER_SETUP_ALL_WAYS.md"])
    assert.ok(existsSync(new URL(f, root)), f);
  const ps = readFileSync(new URL("server/home-windows/Setup-WickedHomeServer.ps1", root), "utf8");
  assert.ok(ps.includes("51820") && ps.includes("CGNAT") && ps.includes("genkey"));
  const vh = readFileSync(new URL("server/vpnhood/Setup-VpnHoodServer.ps1", root), "utf8");
  assert.ok(vh.includes("VpnHoodServer-win-x64") && vh.includes("gen -name Wicked"));
  const sh = readFileSync(new URL("server/own-proxy/install.sh", root), "utf8");
  assert.ok(sh.includes("ssserver -s 0.0.0.0:8388") && sh.includes("systemctl enable --now"));
  assert.ok(!sh.includes("echo \"Install shadowsocks-rust"));
});
test("panel mounted + version", () => {
  const app = readFileSync(new URL("../../src/app/App.tsx", import.meta.url), "utf8");
  assert.ok(app.includes("ServerSetupPanel") && app.includes("v0.8.10"));
});
