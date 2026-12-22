import test from "node:test"; import assert from "node:assert";
import { readFileSync, readdirSync } from "node:fs";
import { FREE_TUNNELS, FREE_TUNNEL_FALLBACK, detectImportKind, validateImport } from "../../src/lib/freetunnels.ts";
import { LAND_PATHS, LAND_POINT_COUNT, projectMap, mapArc } from "../../src/lib/worldmap.ts";

test("free tunnel catalog: a lot of tunnels, every one has a real action + official link, none sellable", () => {
  assert.ok(FREE_TUNNELS.length >= 24, `expected 24+ free tunnels, got ${FREE_TUNNELS.length}`);
  const ids = new Set();
  for (const t of FREE_TUNNELS) {
    assert.ok(!ids.has(t.id), `duplicate ${t.id}`); ids.add(t.id);
    assert.ok(t.action && t.name && t.free && t.limits && t.steps, `${t.id} missing fields`);
    assert.match(t.url, /^https:\/\//, `${t.id} needs official https link`);
    assert.equal(t.sellable, false, `${t.id} third-party free is never sellable`);
  }
  for (const id of ["proton-wg","windscribe-wg","hideme-wg","privado-wg","calyx-ovpn","riseup-ovpn",
    "vpngate-ovpn","warp","tor","psiphon","lantern","i2p","nym","lokinet","outline-ss","amnezia-awg",
    "openvpn-any","headscale","tailscale","netbird","home"])
    assert.ok(ids.has(id), `missing tunnel ${id}`);
  assert.match(FREE_TUNNELS.find(t => t.id === "vpngate-ovpn").warning, /log/i);
  assert.deepEqual([...FREE_TUNNEL_FALLBACK].sort(), [...ids].sort());
  assert.equal(FREE_TUNNEL_FALLBACK[0], "proton-wg");
});

const WG = `[Interface]\nPrivateKey = ${"A".repeat(43)}=\nAddress = 10.2.0.2/32\n[Peer]\nPublicKey = ${"B".repeat(43)}=\nEndpoint = nl.example.com:51820\nAllowedIPs = 0.0.0.0/0, ::/0\n`;
test("import validation: wg/ovpn/awg/ss/vless detected, hooks and weak links refused, secrets not echoed", () => {
  assert.equal(detectImportKind(WG), "wireguard");
  const wg = validateImport(WG);
  assert.ok(wg.ok && wg.connectVia === "connectWireGuard" && !wg.detail.includes("AAAA"));
  const hooked = validateImport(WG.replace("[Peer]", "PostUp = evil.exe\n[Peer]"));
  assert.ok(!hooked.ok && /script hooks/i.test(hooked.detail));
  const awg = validateImport(WG.replace("[Peer]", "Jc = 4\nJmin = 40\nJmax = 70\n[Peer]"));
  assert.equal(awg.kind, "amneziawg"); assert.ok(awg.ok && awg.connectVia === "amneziaStart");
  const ovpn = validateImport("client\ndev tun\nproto udp\nremote vpn.example.com 1194\n<ca>\nx\n</ca>\n");
  assert.equal(ovpn.kind, "openvpn"); assert.ok(ovpn.ok && ovpn.connectVia === "openVpnStart");
  const ssKey = "ss://" + Buffer.from("aes-256-gcm:s3cret-password").toString("base64") + "@host.example.com:8388#mine";
  const ss = validateImport(ssKey);
  assert.ok(ss.ok && ss.connectVia === "proxyStart:shadowsocks" && !ss.detail.includes("s3cret"), "ss wired to bundled sslocal, password hidden");
  const vless = validateImport("vless://123e4567-e89b-12d3-a456-426614174000@host.example.com:443?security=reality&pbk=PK123#mine");
  assert.ok(vless.ok && vless.connectVia === "proxyStart:xray");
  assert.ok(!validateImport("vless://123e4567-e89b-12d3-a456-426614174000@host.example.com:443?security=none").ok);
  assert.ok(!validateImport("hello world").ok);
});

test("world map: real landmass paths for every continent, pins land on land", () => {
  assert.ok(LAND_PATHS.length >= 14, `landmass polygons: ${LAND_PATHS.length}`);
  assert.ok(LAND_POINT_COUNT >= 250, `coastline points: ${LAND_POINT_COUNT}`);
  for (const id of ["north-america","south-america","africa","europe","asia","australia"])
    assert.ok(LAND_PATHS.some(c => c.id === id && c.d.startsWith("M") && c.d.endsWith("Z")), id);
  const nyc = projectMap(40.71, -74.01), lon = projectMap(51.51, -0.13), tok = projectMap(35.68, 139.69);
  assert.ok(nyc.x < lon.x && lon.x < tok.x && lon.y < nyc.y);
  assert.match(mapArc(nyc, lon), /^M [\d.]+ [\d.]+ Q /);
  const panel = readFileSync(new URL("../../src/app/IpMapPanel.tsx", import.meta.url), "utf8");
  assert.ok(panel.includes("LAND_PATHS") && panel.includes("projectMap"), "IP map renders landmass, not a dot");
  const loc = readFileSync(new URL("../../src/app/Enhance3Panel.tsx", import.meta.url), "utf8");
  assert.ok(loc.includes("LAND_PATHS"), "locations map renders landmass too");
});

test("dead-button audit: every button in the app has an onClick; no disabled-without-path", () => {
  const dir = new URL("../../src/app/", import.meta.url);
  for (const f of readdirSync(dir).filter(x => x.endsWith(".tsx"))) {
    const s = readFileSync(new URL(f, dir), "utf8");
    for (const m of s.matchAll(/<button\b[^>]*>/gs))
      assert.ok(m[0].includes("onClick"), `${f}: button without onClick: ${m[0].slice(0, 100)}`);
    for (const m of s.matchAll(/disabled=\{([^}]*)\}/g))
      // connectDisabled = busy||transitioning only (v0.5.2)
      assert.ok(/busy|Busy|transitioning|connectDisabled/.test(m[1]),
        `${f}: disabled not just while busy: disabled={${m[1]}}`);
    assert.ok(!s.includes('href="#"'), `${f}: dead href`);
  }
  const panel = readFileSync(new URL("../../src/app/FreeConnectPanel.tsx", import.meta.url), "utf8");
  for (const fn of ["torStart","warpConnect","appsDetect","validateImport"])
    assert.ok(panel.includes(fn), `chooser wires ${fn}`);
  assert.ok(panel.includes("v.connectVia"), "chooser dispatches validated connectVia to the service bridge");
  const lib = readFileSync(new URL("../../src/lib/freetunnels.ts", import.meta.url), "utf8");
  for (const fn of ["connectWireGuard","openVpnStart","amneziaStart"])
    assert.ok(lib.includes(`connectVia: "${fn}"`), `validateImport routes to ${fn}`);
});

import { FREE_LOCATIONS, FREE_LOCATION_PROVIDERS, locationsByProvider } from "../../src/lib/freelocations.ts";
import { TUNNEL_GROUPS, REDISTRIBUTION_WARNING } from "../../src/lib/freetunnels.ts";
import { OWN_ROUTES, ORACLE_REGIONS, PROVISION_SCRIPTS } from "../../src/lib/ownlocations.ts";
test("provider locations: many pins, labeled provider, action exists, never Wicked", () => {
  assert.ok(FREE_LOCATIONS.length >= 50, `pins ${FREE_LOCATIONS.length}`);
  const tunnelIds = new Set(FREE_TUNNELS.map(t => t.id));
  for (const l of FREE_LOCATIONS) {
    assert.ok(tunnelIds.has(l.tunnelId), `${l.id} action ${l.tunnelId}`);
    assert.ok(l.provider && l.limits && Math.abs(l.lat) <= 90 && Math.abs(l.lon) <= 180);
    assert.ok(!/wicked/i.test(l.provider), "provider pin must not claim Wicked");
  }
  for (const p of ["Proton VPN Free","Windscribe Free","hide.me Free","PrivadoVPN Free","Planet VPN Free"])
    assert.ok(FREE_LOCATION_PROVIDERS.includes(p), p);
  assert.equal(locationsByProvider("Proton VPN Free").length, 10);
  assert.equal(locationsByProvider("Windscribe Free").length, 10);
  const panel = readFileSync(new URL("../../src/app/IpMapPanel.tsx", import.meta.url), "utf8");
  assert.ok(panel.includes("locationsByProvider") && panel.includes("FREE_LOCATION_NOTE"));
});
test("architecture groups + own locations + gaming honesty", () => {
  assert.deepEqual(TUNNEL_GROUPS.map(g => g.id), ["owned","provider","alternative","experimental"]);
  for (const g of TUNNEL_GROUPS) assert.ok(FREE_TUNNELS.some(t => t.group === g.id), g.id);
  assert.match(REDISTRIBUTION_WARNING, /redistribution/);
  assert.ok(FREE_TUNNELS.length >= 44, `tunnels ${FREE_TUNNELS.length}`);
  for (const id of ["amnezia-free","planet-guide","adguard-guide","hotspot-guide","masque-warp","algo-own","pivpn-own","wgeasy-own","zerotier-own"])
    assert.ok(FREE_TUNNELS.some(t => t.id === id), id);
  assert.deepEqual(OWN_ROUTES.map(r => r.id), ["oracle","google","home","aws","paid-vps"]);
  assert.match(OWN_ROUTES.find(r => r.id === "aws").warnings, /card\/bank/);
  assert.match(OWN_ROUTES.find(r => r.id === "oracle").warnings, /reclaim/);
  assert.ok(ORACLE_REGIONS.length >= 12 && PROVISION_SCRIPTS.length >= 5);
  const own = readFileSync(new URL("../../src/app/OwnLocationsPanel.tsx", import.meta.url), "utf8");
  assert.ok(own.includes("not live yet") && own.includes("GamingPanel") && own.includes("MEASURED ONLY"));
});
import { CONNECTION_PRIORITY } from "../../src/lib/freetunnels.ts";
test("John priority order 1-10 wired to real tunnels", () => {
  assert.deepEqual(CONNECTION_PRIORITY.map(p => p.n), [1,2,3,4,5,6,7,8,9,10]);
  const ids = new Set(FREE_TUNNELS.map(t => t.id));
  for (const p of CONNECTION_PRIORITY) assert.ok(ids.has(p.id), p.id);
  assert.equal(CONNECTION_PRIORITY[0].id, "wireguard-any");
  assert.equal(CONNECTION_PRIORITY[9].id, "amnezia-free");
});
