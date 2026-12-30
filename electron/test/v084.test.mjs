import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = p => readFileSync(new URL("../../" + p, import.meta.url), "utf8");

// v0.8.3 on John's PC: adapter created, handshake timeout UDP 51820.
// Root cause: IONOS hardware firewall allows only TCP 22/80/443/8443/8447
// inbound by default; UDP 51820 was never opened in the panel, so
// handshakes die before reaching the VM while HTTPS provisioning works.
// These tests keep the exact cause named everywhere it matters.
test("handshake error names cloud-firewall UDP 51820 (UI EN/ES + service)", () => {
  const simple = read("src/lib/simpleconnect.ts");
  assert.match(simple, /errHandshake: "Server did not answer \(handshake timeout, UDP 51820\)[^"]*IONOS allows only TCP 22\/80\/443\/8443\/8447/);
  assert.match(simple, /errHandshake: "El servidor no respondió \(handshake, UDP 51820\)[^"]*IONOS solo permite TCP 22\/80\/443\/8443\/8447/);
  const round2 = read("src/lib/round2.ts");
  assert.match(round2, /UDP 51820 is likely blocked by the server cloud firewall/);
  const pipe = read("service/Wicked.Core/Ipc/WickedPipeServer.cs");
  assert.match(pipe, /cloud firewall likely blocks UDP 51820 \(IONOS default: TCP 22\/80\/443\/8443\/8447 only/);
});

test("server scripts open WG UDP in host firewall and warn about cloud panel", () => {
  const upd = read("server/deploy/update-server.sh");
  assert.match(upd, /ufw allow "\$\(wg show wg0 listen-port\)\/udp" comment 'Wicked WireGuard'/);
  assert.match(upd, /open UDP \$\(wg show wg0 listen-port\) inbound in your VPS CLOUD firewall panel/);
  assert.match(upd, /IONOS hardware firewall allows only TCP 22\/80\/443\/8443\/8447 by default/);
  const one = read("server/deploy/one-click.sh");
  assert.match(one, /REQUIRED: open UDP \$PORT inbound in the VPS CLOUD firewall panel/);
});

test("directory peers: fresh reported health not overwritten by record count", () => {
  const core = read("server/backend/core.mjs");
  assert.match(core, /health\?\.reported && Date\.now\(\)-store\.servers\[i\]\.health\.at < 5\*60\*1000/);
  assert.match(core, /srv\.health = \{ at:now, reported:true,/);
});

test("ledger keeps 0.8.4 IONOS entry, GO_LIVE names root cause", () => {
  assert.equal(JSON.parse(read("package.json")).version, "0.8.10");
  assert.match(read("src/lib/milestone.ts"), /\{v:"0\.8\.4",what:"Handshake root cause named: IONOS hardware firewall/);
  assert.match(read("docs/GO_LIVE.md"), /IONOS hardware firewall, which by default allows only TCP/);
});
