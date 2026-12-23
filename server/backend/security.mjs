// Narrow service-to-service exception for the local WireGuard sync worker.
// Human/admin writes remain protected by the configured TOTP challenge.
export function isLoopbackAddress(address) {
  const ip = String(address ?? "").toLowerCase().split("%", 1)[0];
  return ip === "::1" || ip === "127.0.0.1" || ip.startsWith("::ffff:127.");
}

export function isLocalPeerSyncRequest(req) {
  if (req?.method !== "POST") return false;
  const path = String(req.url ?? "").split("?", 1)[0];
  return (path === "/admin/peer-sync" || path === "/admin/server-health") && isLoopbackAddress(req.socket?.remoteAddress);
}

export function requiresAdminTotp(req, write, hasValidAdminToken) {
  if (!write) return false;
  return !(hasValidAdminToken && isLocalPeerSyncRequest(req));
}
