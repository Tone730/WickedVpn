// Client auto server pick + support tickets (v0.3.4). Pure logic, tested.
export interface DirectoryLocation {
  id: string; city: string; country: string; kind?: string; sample?: boolean;
  status?: string; loadPct?: number | null; latencyMs?: number | null; peers?: number | null;
}
export function locationScore(loc: DirectoryLocation): number {
  if (loc.sample) return Infinity;
  if (["down", "stale", "disabled"].includes(loc.status ?? "")) return Infinity;
  const load = loc.loadPct ?? 50, lat = loc.latencyMs ?? 100, peers = loc.peers ?? 0;
  return load + Math.min(30, peers) + Math.min(50, lat / 4)
    + (loc.status === "degraded" ? 40 : 0) + (!loc.status || loc.status === "unknown" ? 20 : 0);
}
export function pickBestLocation(locations: DirectoryLocation[], prefs: { country?: string; kind?: string } = {}): DirectoryLocation | null {
  let pool = locations.filter((l) => !l.sample);
  if (prefs.country) pool = pool.filter((l) => l.country.toLowerCase() === prefs.country!.toLowerCase());
  if (prefs.kind) pool = pool.filter((l) => l.kind === prefs.kind);
  const ranked = pool.map((l) => ({ l, s: locationScore(l) })).filter((r) => r.s !== Infinity)
    .sort((a, b) => a.s - b.s);
  return ranked[0]?.l ?? null;
}
export function validateTicket(subject: string, message: string): string | null {
  if (!subject.trim()) return "Subject required.";
  if (subject.trim().length > 120) return "Subject too long (120 max).";
  if (!message.trim()) return "Message required.";
  if (message.trim().length > 4000) return "Message too long (4000 max).";
  return null;
}
