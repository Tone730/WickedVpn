import test from "node:test"; import assert from "node:assert";
import { readFileSync } from "node:fs";
import { FREE_TUNNELS, CONNECTION_PRIORITY, TUNNEL_GROUPS } from "../../src/lib/freetunnels.ts";
import { DETECTABLE_APPS, parseAppsDetect } from "../../src/lib/engines.ts";
import { probeStats, tunnelHealth } from "../../src/lib/health.ts";
import { FREE_LOCATIONS } from "../../src/lib/freelocations.ts";
import { OWN_ROUTES } from "../../src/lib/ownlocations.ts";

test("photo checklist: every source John sent is in the catalog with an action", () => {
  const ids = new Set(FREE_TUNNELS.map(t => t.id));
  for (const id of ["warp","hideme-wg","windscribe-wg","proton-wg","privado-wg","amnezia-free",
    "tunnelbear","urnetwork","psiphon","lantern","riseup-ovpn","vpnbook","peershield","calyx-ovpn",
    "planet-guide","adguard-guide","hotspot-guide","vpngate-ovpn","tor","tailscale","netbird",
    "zerotier-own","outline-ss","headscale","oracle-own","home","vpnhood-own","amnezia-awg",
    "softether","masque-warp","shadowsocks-ss","xray-vless","hysteria2","i2p","nym","lokinet"])
    assert.ok(ids.has(id), `missing ${id}`);
  assert.match(FREE_TUNNELS.find(t => t.id === "vpnbook").warning, /LOGS/);
  assert.match(FREE_TUNNELS.find(t => t.id === "peershield").warning, /AUDIT/);
  assert.deepEqual(OWN_ROUTES.map(r => r.id), ["oracle","google","home","aws","paid-vps"]);
  assert.ok(FREE_LOCATIONS.length >= 60, `pins ${FREE_LOCATIONS.length}`);
  assert.deepEqual(TUNNEL_GROUPS.map(g => g.id), ["owned","provider","alternative","experimental"]);
  assert.equal(CONNECTION_PRIORITY.length, 10);
});

test("v0.5.4 detection: chooser detectIds all parse + service checks fixed paths", () => {
  const detectable = new Set(DETECTABLE_APPS.map(a => a.id));
  const withDetect = FREE_TUNNELS.filter(t => t.detectId);
  assert.ok(withDetect.length >= 12, `detectable entries ${withDetect.length}`);
  for (const t of withDetect) assert.ok(detectable.has(t.detectId), `${t.id} -> ${t.detectId}`);
  const parsed = parseAppsDetect("psiphon:installed,tailscale:installed,netbird:not-found");
  assert.equal(parsed.find(a => a.id === "tailscale").installed, true);
  assert.equal(parsed.find(a => a.id === "netbird").installed, false);
  assert.equal(parsed.length, DETECTABLE_APPS.length);
  const svc = readFileSync(new URL("../../service/Wicked.Core/Engine/ExternalLayers.cs", import.meta.url), "utf8");
  for (const id of detectable) assert.ok(svc.includes(`("${id}",`), `service detects ${id}`);
  assert.ok(!svc.includes("Environment.GetEnvironmentVariable(\"PATH\")"), "never PATH");
  const panel = readFileSync(new URL("../../src/app/FreeConnectPanel.tsx", import.meta.url), "utf8");
  assert.ok(panel.includes("t.detectId") && panel.includes("tunnelHealth"), "panel wires detect + health");
});

test("health verdict: IP move required, stale/DNS degrade, unknown stays unknown", () => {
  assert.equal(tunnelHealth({ beforeIp: null, afterIp: "1.2.3.4" }).verdict, "unknown");
  assert.equal(tunnelHealth({ beforeIp: "1.2.3.4", afterIp: "1.2.3.4" }).verdict, "not-protected");
  assert.equal(tunnelHealth({ beforeIp: "1.2.3.4", afterIp: "5.6.7.8", handshakeAgeSec: 10, dnsInside: true }).verdict, "protected");
  assert.equal(tunnelHealth({ beforeIp: "1.2.3.4", afterIp: "5.6.7.8", handshakeAgeSec: 999 }).verdict, "degraded");
  assert.equal(tunnelHealth({ beforeIp: "1.2.3.4", afterIp: "5.6.7.8", dnsInside: false }).verdict, "degraded");
});

test("gaming probe stats: measured only, loss/jitter real math", () => {
  assert.equal(probeStats([]).grade, "unknown");
  assert.equal(probeStats([20, 21]).grade, "unknown");
  const good = probeStats([20, 22, 21, 23, 20]);
  assert.equal(good.grade, "excellent"); assert.equal(good.lossPct, 0);
  const lossy = probeStats([30, null, 90, null, 200, 40]);
  assert.ok(lossy.lossPct > 30); assert.equal(lossy.grade, "poor");
  assert.match(lossy.note, /Measured/);
});
