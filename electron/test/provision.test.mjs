import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createStore, createAccount, adminSetPlan, registerEnvServer,
  requestConnection, peerSyncPlan, directoryOf, health } from "../../server/backend/core.mjs";
const read = p => readFileSync(new URL("../../" + p, import.meta.url), "utf8");
const PUB = "A".repeat(43) + "=";

test("v0.6.2 auto-provision: env server registers, account+plan gates, peer sync adds", () => {
  const store = createStore();
  assert.equal(registerEnvServer(store, {}).ok, false, "no env = no fake server");
  const reg = registerEnvServer(store, { WICKED_SERVER_HOST: "74.208.225.26",
    WICKED_SERVER_WG_PUBLIC_KEY: PUB });
  assert.equal(reg.ok, true);
  assert.equal(directoryOf(store).sample, false);
  assert.equal(health(store).directorySample, false);
  const { accountNumber } = createAccount(store);
  // Pending/no-plan cannot provision.
  let r = requestConnection(store, accountNumber, "dev-12345678", { clientPublicKey: PUB });
  assert.equal(r.ok, false);
  assert.equal(adminSetPlan(store, accountNumber, "pro").ok, true);
  r = requestConnection(store, accountNumber, "dev-12345678", { clientPublicKey: PUB });
  assert.equal(r.ok, true, r.error);
  assert.ok(r.config.includes("__WICKED_PRIVATE_KEY__"), "template only, no private key from server");
  assert.ok(r.config.includes("Endpoint = 74.208.225.26:51820"));
  const plan = peerSyncPlan(store, "wicked-1");
  assert.equal(plan.keepPeers.length, 1);
  assert.match(plan.keepPeers[0].allowedIps, /^10\.8\.0\.\d+\/32$/);
  assert.equal(plan.remove.length, 0, "keep peers are never in remove list");
});

test("v0.6.2 peer-sync script adds keepPeers, removes only remove list", () => {
  const sh = read("server/wireguard/peer-sync.sh");
  assert.ok(sh.includes("keepPeers") && sh.includes("allowed-ips"));
  assert.ok(!sh.includes("grep -o"), "old remove-everyone grep is gone");
  assert.ok(sh.includes("plan.remove"));
  const upd = read("server/deploy/update-server.sh");
  for (const f of ["WICKED_SERVER_WG_PUBLIC_KEY", "sslip.io", "wicked-sync.timer",
    "owner-account.txt", "caddy"]) assert.ok(upd.includes(f), f);
});

test("v0.6.2 service provisioning: keypair in-service, HTTPS only, vaulted account", () => {
  const prov = read("service/Wicked.Core/Engine/WickedProvisioner.cs");
  assert.ok(prov.includes("genkey") && prov.includes("74-208-225-26.sslip.io"));
  assert.ok(prov.includes('uri.Scheme != "https"'), "account never over HTTP");
  assert.ok(prov.includes("__WICKED_PRIVATE_KEY__"));
  const svc = read("service/Wicked.Core/Ipc/WickedPipeServer.cs");
  assert.ok(svc.includes('case "provision-connect"') && svc.includes("SaveAccount"));
  assert.ok(svc.includes("WireGuardHandshakeException"), "handshake retry/proof");
  const panel = read("src/app/SimpleConnectPanel.tsx");
  assert.ok(panel.includes("provisionConnect") && panel.includes('role="alert"'),
    "visible error banner at top, never silent");
  assert.ok(panel.includes("r.detail"), "service detail surfaced");
});

test("v0.6.2 crash guards: app never silent-closes on import/connect errors", () => {
  const main = read("electron/main.cjs");
  for (const f of ["uncaughtException", "unhandledRejection", "render-process-gone",
    "crash.log", "win.reload()"]) assert.ok(main.includes(f), f);
  assert.ok(main.includes("nothing is connected"), "IPC failure returns visible error");
});
