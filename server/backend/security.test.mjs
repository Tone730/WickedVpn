import test from "node:test";
import assert from "node:assert/strict";
import { isLoopbackAddress, isLocalPeerSyncRequest, requiresAdminTotp } from "./security.mjs";

test("recognizes IPv4, IPv6, and IPv4-mapped loopback addresses", () => {
  for (const address of ["127.0.0.1", "::1", "::ffff:127.0.0.1", "::ffff:127.42.0.9", "::1%lo0"]) {
    assert.equal(isLoopbackAddress(address), true, address);
  }
});

test("rejects non-loopback addresses", () => {
  for (const address of ["74.208.225.26", "10.0.0.2", "192.168.1.5", "2001:db8::1", "", null]) {
    assert.equal(isLoopbackAddress(address), false, String(address));
  }
});

test("limits the exception to local POST /admin/peer-sync", () => {
  const request = (method, url, remoteAddress) => ({ method, url, socket: { remoteAddress } });
  assert.equal(isLocalPeerSyncRequest(request("POST", "/admin/peer-sync", "127.0.0.1")), true);
  assert.equal(isLocalPeerSyncRequest(request("POST", "/admin/peer-sync?serverId=wicked-1", "::1")), true);
  assert.equal(isLocalPeerSyncRequest(request("POST", "/admin/peer-sync", "74.208.225.26")), false);
  assert.equal(isLocalPeerSyncRequest(request("GET", "/admin/peer-sync", "127.0.0.1")), false);
  assert.equal(isLocalPeerSyncRequest(request("POST", "/admin/plan", "127.0.0.1")), false);
});

test("skips TOTP only for loopback peer-sync with a valid admin token", () => {
  const request = (method, url, remoteAddress) => ({ method, url, socket: { remoteAddress } });
  assert.equal(requiresAdminTotp(request("POST", "/admin/peer-sync", "127.0.0.1"), true, true), false);
  assert.equal(requiresAdminTotp(request("POST", "/admin/peer-sync", "127.0.0.1"), true, false), true);
  assert.equal(requiresAdminTotp(request("POST", "/admin/peer-sync", "74.208.225.26"), true, true), true);
  assert.equal(requiresAdminTotp(request("POST", "/admin/plan", "127.0.0.1"), true, true), true);
  assert.equal(requiresAdminTotp(request("GET", "/admin/peer-sync", "127.0.0.1"), false, true), false);
});
