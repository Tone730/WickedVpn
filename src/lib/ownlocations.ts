// v0.5.3: build OUR OWN locations — free infrastructure, honest warnings.
// No fake live Wicked locations: a region below is "your server once
// provisioned, not live yet" until the script runs, UDP is open, the server
// is added in Admin, and a real handshake + IP check passes.
export interface OwnRoute {
  id: string; name: string; url: string; free: string; warnings: string; steps: string[];
}
export const OWN_ROUTES: OwnRoute[] = [
  { id: "oracle", name: "Oracle Cloud Always Free (priority owned servers)",
    url: "https://www.oracle.com/cloud/free/",
    free: "Always Free ARM VM (up to 4 OCPU/24 GB total per official page — check current), 10 TB/mo egress, own WireGuard + backend directory.",
    warnings: "Card required for identity verify (may ask; $0 if you stay inside Always Free — set budget alerts). Idle instances can be reclaimed. Capacity varies by region; Always Free is home-region only. Risky to sell on: free tier can change/be reclaimed — beta/personal first, paid VPS before charging customers.",
    steps: ["Create Oracle account (card for verify) and pick home region near you",
      "Create Always Free Ubuntu VM, open UDP 51820 in the security list",
      "SSH in, clone WickedVpn, run: sudo bash server/deploy/provision-first-server.sh 51820",
      "Run server/deploy/verify-server.sh — copy the server public key",
      "Add the server in Admin (host, port, public key) so the directory serves it",
      "Connect from the app; Connected only after handshake + IP moves on the map"] },
  { id: "google", name: "Google Cloud free (small test only)",
    url: "https://cloud.google.com/free",
    free: "Always-free e2-micro in select US regions + 90-day trial credit for new accounts (check official terms).",
    warnings: "Outbound/egress limits are tiny on free (about 1 GB/mo from North America per official page — check current), so it's a test box, not a real VPN location. Trial traps: after trial/credit, billing can start — set budget alerts and never sell on it.",
    steps: ["Create project + budget alert first", "Create e2-micro in a free-tier US region",
      "Open UDP 51820 firewall", "Run provision script, verify, add in Admin",
      "Use for testing only; move to Oracle/home/paid VPS for real use"] },
  { id: "home", name: "Home-hosted WireGuard (only no-card route)",
    url: "https://www.wireguard.com/",
    free: "Your PC/router/Pi is the server. Residential IP, $0, no card, no signup.",
    warnings: "Needs public IP + UDP port-forward; CGNAT (shared ISP IP) breaks inbound — then use a VPS or overlay. Upload speed is the ceiling, no DDoS protection, personal/beta only.",
    steps: ["Settings → Home server wizard: generate server + peers",
      "Forward UDP 51820 on your router to this PC",
      "Check public IP in the wizard (CGNAT warning shows if shared)",
      "Import peer .conf on the other device / connect and verify IP moves"] },
  { id: "aws", name: "AWS (NOT no-card — John hit this)",
    url: "https://aws.amazon.com/free/",
    free: "Free tier exists but signup asks for card/bank info.",
    warnings: "Never claim AWS is no-card: John tried 2026-12-22 and AWS asked for card/bank. Egress charges after free allowances; budget alerts mandatory.",
    steps: ["Only if you accept card-on-file", "Budget alert first", "Small instance + UDP open",
      "Provision script → verify → Admin"] },
  { id: "paid-vps", name: "Paid VPS (~$5/mo, when selling)",
    url: "https://www.ovhcloud.com/en/vps/",
    free: "Not free — this is the sellable step after free proof (e.g. OVH-style anti-DDoS VPS).",
    warnings: "Selling on free tiers risks reclaim/ToS shutdown. Charge customers only on infrastructure you control with headroom, after lawyer/signing/audit gates.",
    steps: ["Pick region near customers", "Provision script", "Verify + Admin + benchmark vs Mullvad",
      "Then payments/lawyer/signing before taking money"] },
];
export const ORACLE_REGIONS = [
  "us-ashburn-1 (Virginia)", "us-phoenix-1 (Arizona)", "us-sanjose-1 (California)",
  "ca-toronto-1 (Canada)", "sa-saopaulo-1 (Brazil)", "uk-london-1 (UK)",
  "eu-frankfurt-1 (Germany)", "eu-amsterdam-1 (Netherlands)", "eu-paris-1 (France)",
  "eu-zurich-1 (Switzerland)", "ap-tokyo-1 (Japan)", "ap-sydney-1 (Australia)",
  "ap-mumbai-1 (India)", "ap-singapore-1 (Singapore)", "me-dubai-1 (UAE)",
  "af-johannesburg-1 (South Africa)",
] as const;
export const PROVISION_SCRIPTS = [
  { id: "provision", label: "Provision first server (WireGuard + backend + sync)",
    cmd: "sudo bash server/deploy/provision-first-server.sh 51820" },
  { id: "dryrun", label: "Dry-run first (changes nothing)",
    cmd: "bash server/deploy/provision-first-server.sh 51820 --dry-run" },
  { id: "verify", label: "Verify server + print public key for Admin",
    cmd: "bash server/deploy/verify-server.sh" },
  { id: "addclient", label: "Add a WireGuard client peer",
    cmd: "bash server/wireguard/add-client.sh <name>" },
  { id: "backend", label: "Deploy backend (admin/accounts)",
    cmd: "bash server/deploy/deploy-backend.sh" },
  { id: "https", label: "Enable HTTPS for backend/admin",
    cmd: "bash server/deploy/enable-https.sh <your-domain>" },
] as const;
export const OWN_LOCATION_NOTE =
  "Public relay directory (VPN Gate-style) stays optional/experimental, never default. Owned locations become real only after provisioning + UDP open + Admin directory + handshake/IP proof — until then every region here is 'not live yet'.";
