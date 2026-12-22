// v0.5.3: free provider LOCATIONS — labeled by provider, never Wicked-owned,
// no fake ping/load/handshake. Checked 2026-12-22 against official pages
// where noted; unverified entries say so. Own-use only, no scraping, no
// bundled credentials/configs, no resale. Pin coords are approximate city
// centers for the map, not server addresses.
export interface FreeLocation {
  id: string; provider: string; tunnelId: string; // action in FREE_TUNNELS
  city: string; country: string; lat: number; lon: number;
  limits: string; verified: boolean; note?: string;
}
const L = (provider: string, tunnelId: string, limits: string, verified: boolean) =>
  (city: string, country: string, lat: number, lon: number, note?: string): FreeLocation => ({
    id: `${tunnelId}-${country.toLowerCase().replace(/[^a-z]+/g, "-")}-${city.toLowerCase().replace(/[^a-z]+/g, "-")}`,
    provider, tunnelId, city, country, lat, lon, limits, verified, note });

const proton = L("Proton VPN Free", "proton-wg",
  "Unlimited data, 1 device; free country auto-assigned/random (change = random, cooldown)", true);
const windscribe = L("Windscribe Free", "windscribe-wg",
  "10 GB/mo with confirmed email (2 GB without), unlimited devices, you choose country", true);
const hideme = L("hide.me Free", "hideme-wg",
  "Unlimited data, 1 connection, 8 locations claimed (7 named on official pages)", true);
const privado = L("PrivadoVPN Free", "privado-wg",
  "10 GB/30 days then slow, 1 device; some locations virtual (IP country ≠ server country)", false);
const planet = L("Planet VPN Free", "planet-guide",
  "No data cap, no sign-up, ads on free; official app only", true);
const zoog = L("ZoogVPN Free", "zoog-guide", "10 GB/mo, 1 device; official app/config per their site", false);
const browsec = L("Browsec Free", "browsec-guide",
  "Free browser-extension locations; check official page for current limits", false);
const riseup = L("Riseup VPN", "riseup-ovpn",
  "Free, donation-funded, no account; small network — check official page", false);

export const FREE_LOCATIONS: FreeLocation[] = [
  // Proton Free — 10 countries (official: protonvpn.com/free-vpn/server)
  proton("New York area", "United States", 40.71, -74.01), proton("Toronto area", "Canada", 43.65, -79.38),
  proton("Mexico City area", "Mexico", 19.43, -99.13), proton("Amsterdam area", "Netherlands", 52.37, 4.9),
  proton("Warsaw area", "Poland", 52.23, 21.01), proton("Bucharest area", "Romania", 44.43, 26.1),
  proton("Oslo area", "Norway", 59.91, 10.75), proton("Zurich area", "Switzerland", 47.38, 8.54),
  proton("Tokyo area", "Japan", 35.68, 139.69), proton("Singapore", "Singapore", 1.35, 103.82),
  // Windscribe Free — 10 countries (official: windscribe.com/features/use-for-free)
  windscribe("New York area", "United States", 40.71, -74.01), windscribe("Toronto area", "Canada", 43.65, -79.38),
  windscribe("London area", "United Kingdom", 51.51, -0.13), windscribe("Hong Kong", "Hong Kong", 22.32, 114.17),
  windscribe("Paris area", "France", 48.86, 2.35), windscribe("Frankfurt area", "Germany", 50.11, 8.68),
  windscribe("Amsterdam area", "Netherlands", 52.37, 4.9), windscribe("Zurich area", "Switzerland", 47.38, 8.54),
  windscribe("Oslo area", "Norway", 59.91, 10.75), windscribe("Bucharest area", "Romania", 44.43, 26.1),
  // hide.me Free — 7 named (official: hide.me/en/free-vpn)
  hideme("Helsinki area", "Finland", 60.17, 24.94), hideme("Zurich area", "Switzerland", 47.38, 8.54),
  hideme("New York area", "United States", 40.71, -74.01), hideme("London area", "United Kingdom", 51.51, -0.13),
  hideme("Paris area", "France", 48.86, 2.35), hideme("Amsterdam area", "Netherlands", 52.37, 4.9),
  hideme("Frankfurt area", "Germany", 50.11, 8.68),
  // Privado Free — 10 countries reported (official free page; list varies, some virtual)
  privado("Buenos Aires area", "Argentina", -34.6, -58.38), privado("São Paulo area", "Brazil", -23.55, -46.63),
  privado("Toronto area", "Canada", 43.65, -79.38), privado("Paris area", "France", 48.86, 2.35),
  privado("Frankfurt area", "Germany", 50.11, 8.68), privado("Mexico City area", "Mexico", 19.43, -99.13),
  privado("Amsterdam area", "Netherlands", 52.37, 4.9), privado("Zurich area", "Switzerland", 47.38, 8.54),
  privado("London area", "United Kingdom", 51.51, -0.13), privado("Washington area", "United States", 38.9, -77.04),
  // Planet VPN Free — 6 locations / 5 countries (official: freevpnplanet.com/free-vpn-servers)
  planet("New York", "United States", 40.71, -74.01), planet("Portland", "United States", 45.52, -122.68),
  planet("London area", "United Kingdom", 51.51, -0.13), planet("Frankfurt area", "Germany", 50.11, 8.68),
  planet("Amsterdam area", "Netherlands", 52.37, 4.9), planet("Paris area", "France", 48.86, 2.35),
  // ZoogVPN Free — 5 reported
  zoog("Washington area", "United States", 38.9, -77.04), zoog("London area", "United Kingdom", 51.51, -0.13),
  zoog("Amsterdam area", "Netherlands", 52.37, 4.9), zoog("Frankfurt area", "Germany", 50.11, 8.68),
  zoog("Singapore", "Singapore", 1.35, 103.82),
  // Browsec Free — reported extension locations
  browsec("Amsterdam area", "Netherlands", 52.37, 4.9), browsec("Singapore", "Singapore", 1.35, 103.82),
  browsec("London area", "United Kingdom", 51.51, -0.13), browsec("New York area", "United States", 40.71, -74.01),
  // Riseup — small network, unverified list
  riseup("Seattle area", "United States", 47.61, -122.33), riseup("Miami area", "United States", 25.76, -80.19),
  riseup("Montreal area", "Canada", 45.5, -73.57), riseup("New York area", "United States", 40.71, -74.01),
  riseup("Paris area", "France", 48.86, 2.35),
  // VPNBook free public servers (official page) — LOGS IP+time, experimental
  ...(["United States","Canada","United Kingdom","Germany","France","Poland"] as const).map((country, i) => ({
    id: `vpnbook-${country.toLowerCase().replace(/[^a-z]+/g, "-")}`, provider: "VPNBook Free (logs IP+time)",
    tunnelId: "vpnbook", city: "Public server", country,
    lat: [39.8, 56.1, 51.51, 50.11, 48.86, 52.23][i], lon: [-98.58, -106.35, -0.13, 8.68, 2.35, 21.01][i],
    limits: "Free public server; LOGS IP + connection time — not default privacy", verified: true })),
  // Hotspot Shield Basic — 1 US virtual location, no choice (official support page)
  { id: "hotspot-us", provider: "Hotspot Shield Basic (free)", tunnelId: "hotspot-guide",
    city: "United States (auto, no choice)", country: "United States", lat: 39.8, lon: -98.58,
    limits: "Ad-supported, 1 device, daily data limit (500 MB/day per official support; check current), US IP only",
    verified: true },
];

export const FREE_LOCATION_PROVIDERS = [...new Set(FREE_LOCATIONS.map(l => l.provider))];
export const locationsByProvider = (provider: string) =>
  provider === "all" ? FREE_LOCATIONS : FREE_LOCATIONS.filter(l => l.provider === provider);
export const FREE_LOCATION_NOTE =
  "These are OTHER providers' free locations — not Wicked servers. No ping/load is shown because Wicked doesn't measure their servers. Click a pin, then connect via that provider's official config/app from the Connect chooser. Own use only; providers do not grant redistribution.";
// No-pin honest entries: AdGuard free (10 locations advertised, not itemised
// on official page), TunnelBear free (2 GB/mo, country selection now paid —
// automatic), Calyx (small network, status check official site), VPN Gate
// (manual relay list changes; logs warning), Tor (exit country varies;
// preference via torrc ExitNodes is a preference, not a guarantee),
// WARP (nearest Cloudflare point, IP stays near you).
export const NO_PIN_FREE = [
  { provider: "AdGuard VPN Free", detail: "3 GB/mo fast traffic, 10 locations advertised (not itemised officially), 2 devices — official app." },
  { provider: "TunnelBear Free", detail: "2 GB/mo; country selection moved to paid — free connects automatically. Official app." },
  { provider: "Calyx VPN", detail: "Free nonprofit, no account; small network — check official site for current status/locations." },
  { provider: "VPN Gate", detail: "Manual public relays, countries change; relays log — never sensitive use." },
  { provider: "Tor", detail: "Exit country varies; ExitNodes preference is not a guarantee. Bundled, one click." },
  { provider: "Cloudflare WARP", detail: "Nearest Cloudflare point; IP stays near your real location. Official client." },
] as const;
