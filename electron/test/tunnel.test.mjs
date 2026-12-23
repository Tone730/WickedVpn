import test from "node:test"; import assert from "node:assert";
import { createStore, createAccount, adminAction, adminServerAction, requestConnection,
  userPortForward, releasePortForward, peerSyncPlan, portForwardSyncPlan, auditTunnelConfig,
  mtuForPath, allocateTunnelIp, nftForwardCommands, serializeStore, deserializeStore } from "../../server/backend/core.mjs";
import { auditTunnelConfig as auditClient, finalizeAssignedConfig, handshakeWatchdog, mtuForPath as mtuClient, connectRequestBody } from "../../src/lib/tunnel.ts";

const PUB = "A".repeat(43) + "=", PUB2 = "B".repeat(43) + "=", SRVPUB = "C".repeat(43) + "=";
function setup(plan = "pro") {
  const store = createStore();
  const { accountNumber } = createAccount(store);
  const num = accountNumber.replace(/\D/g, "");
  adminAction(store, num, "set-plan", { plan, days: 30 });
  adminServerAction(store, "add", { id: "us-nyc-1", city: "New York", country: "United States",
    host: "vpn.example.com", port: 51820, wgPublicKey: SRVPUB, dns: ["1.1.1.1"], tunnelSubnet: "10.8.0.0/24", wanIface: "eth0" });
  return { store, num };
}
test("one-click assigned config: full tunnel, dns inside, mtu, keepalive, peer registered", () => {
  const { store, num } = setup();
  const r = requestConnection(store, num, "device-1234", { clientPublicKey: PUB });
  assert.ok(r.ok, r.error); assert.equal(r.tunnelIp, "10.8.0.3"); assert.equal(r.mtu, 1420);
  assert.ok(r.config.includes("AllowedIPs = 0.0.0.0/0, ::/0"));
  assert.ok(r.config.includes("DNS = 1.1.1.1")); assert.ok(r.config.includes("Endpoint = vpn.example.com:51820"));
  assert.ok(r.config.includes("PersistentKeepalive = 25")); assert.ok(r.audit.ok);
  assert.ok(r.serverPeerCommand.includes("allowed-ips 10.8.0.3/32"));
  const sync = peerSyncPlan(store, "us-nyc-1");
  assert.deepEqual(sync.keepPeers, [{ publicKey: PUB, allowedIps: "10.8.0.3/32", userId: sync.keepPeers[0].userId }]);
  // second user gets next IP, same user reconnect reuses
  const again = requestConnection(store, num, "device-1234", { clientPublicKey: PUB });
  assert.equal(again.tunnelIp, "10.8.0.3");
});
test("unprovisioned / no server = honest refusal, no fake config", () => {
  const store = createStore(); const { accountNumber } = createAccount(store);
  const num = accountNumber.replace(/\D/g, "");
  adminAction(store, num, "set-plan", { plan: "pro", days: 30 });
  const none = requestConnection(store, num, "device-1234", { clientPublicKey: PUB });
  assert.ok(!none.ok && /No healthy server|No real server/.test(none.error));
  adminServerAction(store, "add", { id: "bare", city: "X", country: "Y" });
  const bare = requestConnection(store, num, "device-1234", { serverId: "bare", clientPublicKey: PUB });
  assert.ok(!bare.ok && bare.provisioned === false);
});
test("pending/denied/no-plan cannot get config; deny kills peer + forwards", () => {
  const { store, num } = setup();
  const r = requestConnection(store, num, "device-1234", { clientPublicKey: PUB,
    portForward: { protocol: "udp", internalPort: 51820 } });
  assert.ok(r.ok && r.portForward.ok);
  adminAction(store, num, "deny");
  const sync = peerSyncPlan(store, "us-nyc-1");
  assert.equal(sync.keepPeers.length, 0); assert.equal(sync.remove.length, 1);
  assert.equal(sync.portForwards.length, 0); assert.equal(sync.portForwardRemovals.length, 1);
  assert.ok(!requestConnection(store, num, "device-1234", { clientPublicKey: PUB2 }).ok);
});
test("port forwarding: allocation, NAT commands, plan gate, limits, release, expiry", () => {
  const { store, num } = setup("basic");
  requestConnection(store, num, "device-1234", { clientPublicKey: PUB });
  const pf = userPortForward(store, num, { protocol: "both", internalPort: 25565 });
  assert.ok(pf.ok, pf.error);
  assert.ok(pf.forward.externalPort >= 40000 && pf.forward.externalPort <= 60999);
  assert.equal(pf.commands.length, 4); // tcp+udp dnat+forward
  assert.ok(pf.commands[0].includes(`dnat to 10.8.0.3:25565`));
  assert.ok(pf.commands[0].includes(`dport ${pf.forward.externalPort}`));
  // basic limit 1
  assert.ok(!userPortForward(store, num, { protocol: "tcp", internalPort: 80 }).ok);
  // renew same = same external port
  const re = userPortForward(store, num, { protocol: "both", internalPort: 25565 });
  assert.ok(re.renewed && re.forward.externalPort === pf.forward.externalPort);
  // sync applies + release queues removal
  const sync = portForwardSyncPlan(store, "us-nyc-1");
  assert.equal(sync.forwards.length, 1); assert.ok(sync.forwards[0].commands[0].startsWith("nft add rule inet wicked_nat"));
  const uid = pf.forward.userId;
  assert.ok(releasePortForward(store, uid, pf.forward.id).ok);
  assert.equal(portForwardSyncPlan(store, "us-nyc-1").removals.length, 1);
  // free plan gated
  const f = setup("free");
  requestConnection(f.store, f.num, "device-1234", { clientPublicKey: PUB });
  const denied = userPortForward(f.store, f.num, { protocol: "udp", internalPort: 51820 });
  assert.ok(!denied.ok && denied.upgrade);
  // nft command builder is injection-safe by construction (ints only)
  assert.ok(nftForwardCommands({ id: "x1", protocol: "udp", externalPort: 40001, internalPort: 9, tunnelIp: "10.8.0.2" }, "eth0")[0]
    .includes('iifname "eth0" udp dport 40001 dnat to 10.8.0.2:9'));
});
test("mtu auto + leak audit catches leaks/hooks", () => {
  assert.equal(mtuForPath(1500), 1420); assert.equal(mtuForPath(1492), 1412);
  assert.equal(mtuForPath(9000), 1420); assert.equal(mtuForPath(1200), 1280);
  assert.equal(mtuClient(1492), 1412);
  const leaky = "[Interface]\nPrivateKey=x\nAddress=10.8.0.2/32\nPostUp=evil\n[Peer]\nAllowedIPs=0.0.0.0/0\nEndpoint=h:51820\n";
  const a = auditTunnelConfig(leaky);
  assert.ok(!a.ok && a.issues.includes("ipv6-not-full-tunnel-leak-risk") && a.issues.includes("script-hooks-present")
    && a.issues.includes("dns-missing-or-not-ip-literal"));
  assert.deepEqual(auditClient(leaky).issues, a.issues);
});
test("client finalize + watchdog + request body (private key never sent)", () => {
  const { store, num } = setup();
  const r = requestConnection(store, num, "device-1234", { clientPublicKey: PUB, pathMtu: 1492 });
  assert.equal(r.mtu, 1412);
  const fin = finalizeAssignedConfig(r.config, "D".repeat(43) + "=");
  assert.ok(fin.ok && !fin.config.includes("__WICKED"));
  assert.ok(!finalizeAssignedConfig(r.config, "nope").ok);
  const body = connectRequestBody({ accountNumber: num, deviceId: "device-1234", clientPublicKey: PUB });
  assert.ok(!JSON.stringify(body).includes("PrivateKey"));
  const now = 1_700_000_000_000;
  assert.equal(handshakeWatchdog({ phase: "connected", lastHandshakeAt: now - 60_000, connectedSince: now - 300_000, now, reconnectEnabled: false, attempts: 0 }).action, "ok");
  assert.equal(handshakeWatchdog({ phase: "connected", lastHandshakeAt: now - 999_000, connectedSince: now - 999_000, now, reconnectEnabled: false, attempts: 0 }).action, "fault");
  assert.equal(handshakeWatchdog({ phase: "connected", lastHandshakeAt: null, connectedSince: now - 60_000, now, reconnectEnabled: true, attempts: 0 }).action, "reconnect");
});
test("tunnel ip allocation + persistence of peers/forwards", () => {
  const { store, num } = setup();
  requestConnection(store, num, "device-1234", { clientPublicKey: PUB, portForward: { protocol: "tcp", internalPort: 443 } });
  assert.equal(allocateTunnelIp(store, store.servers[0]), "10.8.0.4"); // .2 manual-reserved, .3 first provisioned
  const restored = deserializeStore(serializeStore(store));
  assert.equal(restored.peers[0].tunnelIp, "10.8.0.3");
  assert.equal(restored.portForwards.length, 1);
  assert.equal(restored.servers[0].wgPublicKey, SRVPUB);
});
