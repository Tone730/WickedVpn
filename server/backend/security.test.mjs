import test from "node:test";
import assert from "node:assert/strict";
import { isLoopbackAddress, isLocalPeerSyncRequest } from "./security.mjs";

test("recognizes IPv4, IPv6, and IPv4-mapped loopback addresses", () => {
  for (const address of ["127.0.0.1", "::1", "::ffff:127.0.0.1", "::ffff:127.42.0.9", "::1%lo0"]) {
    assert.equal(isLoopbackAddress(address), true, address);
  }
});

test("does not treat non-loopback addresses as local", () => {
  for (const address of ["74.208.225.26", "10.0.0.2", "192.168.1.5", "2001:db8::1", "", null]) {
    assert.equal(isLoopbackAddress(address), false, String(address));
  }
});

test("only the local POST peer-sync route receives the machine exception", () => {
  const request = (method, url, remoteAddress) => ({ method, url, socket: { remoteAddress } });
  assert.equal(isLocalPeerSyncRequest(request("POST", "/admin/peer-sync", "127.0.0.1")), true);
  assert.equal(isLocalPeerSyncRequest(request("POST", "/admin/peer-sync?serverId=default", "::1")), true);
  assert.equal(isLocalPeerSyncRequest(request("POST", "/admin/peer-sync", "74.208.225.26")), false);
  assert.equal(isLocalPeerSyncRequest(request("GET", "/admin/peer-sync", "127.0.0.1")), false);
  assert.equal(isLocalPeerSyncRequest(request("POST", "/admin/peers", "127.0.0.1")), false);
});
