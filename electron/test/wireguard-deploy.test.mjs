import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");

test("WireGuard installer applies the requested UDP port consistently", () => {
  const install = read("../../server/wireguard/install.sh");
  const nft = read("../../server/wireguard/nftables-wicked.conf");
  const oneClick = read("../../server/deploy/one-click.sh");
  assert.match(install, /PORT="\$\{1:-51820\}"/);
  assert.match(install, /ListenPort = \$PORT/);
  assert.match(install, /__PORT__/);
  assert.match(install, /ufw route allow in on wg0 out on "\$IFACE"/);
  assert.match(nft, /__IFACE__/);
  assert.match(oneClick, /install\.sh" "\$PORT"/);
});

test("WireGuard installer never flushes or replaces unrelated firewall rules", () => {
  const install = read("../../server/wireguard/install.sh");
  const nft = read("../../server/wireguard/nftables-wicked.conf");
  assert.doesNotMatch(install, /nft\s+flush\s+ruleset/i);
  assert.doesNotMatch(nft, /flush\s+ruleset/i);
  assert.match(install, /nft delete table ip wicked_nat/);
  assert.match(nft, /table ip wicked_nat/);
  assert.doesNotMatch(nft, /policy drop/);
});

test("deployment fails closed when WireGuard installation or verification fails", () => {
  const oneClick = read("../../server/deploy/one-click.sh");
  const provision = read("../../server/deploy/provision-first-server.sh");
  const verify = read("../../server/deploy/verify-server.sh");
  assert.match(oneClick, /bash "\$SCRIPT_DIR\/wireguard\/install\.sh" "\$PORT"\s*$/m);
  assert.doesNotMatch(oneClick, /install\.sh.*\|\|\s*true/);
  assert.match(provision, /bash "\$SCRIPT_DIR\/verify-server\.sh"\s*$/m);
  assert.doesNotMatch(provision, /verify-server\.sh.*\|\|\s*true/);
  assert.match(verify, /systemctl is-active --quiet wg-quick@wg0/);
  assert.match(verify, /wg show wg0 listen-port/);
});

test("generated client profiles use the actual server port and avoid unrouted IPv6", () => {
  const addClient = read("../../server/wireguard/add-client.sh");
  assert.match(addClient, /wg show "\$IFACE" listen-port/);
  assert.match(addClient, /Endpoint = \$HOST:\$PORT/);
  assert.match(addClient, /AllowedIPs = 0\.0\.0\.0\/0/);
  assert.doesNotMatch(addClient, /AllowedIPs = 0\.0\.0\.0\/0,\s*::\/0/);
});
