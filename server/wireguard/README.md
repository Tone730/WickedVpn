# Wicked VPN WireGuard server pack

Deploy on a Debian/Ubuntu VPS with a public IPv4 address. One VPS in a
region provides one real datacenter exit; repeat per region for location
choices. Residential exits require a separate, consenting node operator.

## Deploy

1. Copy this folder to the VPS.
2. Run `sudo bash install.sh [udp-port]` (default 51820).
3. Open the same UDP port in the VPS provider's network firewall.
4. Run `sudo bash add-client.sh device-name vpn.example.com` and import
   the generated profile into Wicked (Settings → Import WireGuard config).
5. Verify a handshake and public IPv4 change before relying on the route.

The installer detects the default IPv4 egress interface and passes the
selected port into WireGuard and the owned NAT table. It never runs
`nft flush ruleset`, never replaces global firewall input/forward policy,
and only deletes the `ip wicked_nat` table it owns. If UFW is active, it
adds a UDP listener rule and a routed forwarding rule. Other host
firewalls and cloud firewalls may still need explicit UDP and forwarding
rules.

## Honest network limits

- Current server profiles are IPv4 full-tunnel only. IPv6 is not routed
  through this server yet; do not add `::/0` until native IPv6 forwarding,
  firewalling, and leak tests are implemented.
- DNS uses 1.1.1.1 for client profiles. A production resolver inside the
  tunnel is a separate follow-up.
- NAT provides internet egress only when the VPS has working IPv4 internet.
- The basic nftables NAT does not provide volumetric DDoS protection.
  Upstream scrubbing from the host is required for large attacks.
- WireGuard is efficient, but latency depends on region, routing, load,
  and packet loss. Test from the actual gaming connection.

## Firewall ownership

Wicked owns only the `ip wicked_nat` table. Do not add global flushes or
global default-drop chains to this installer. Existing firewall managers
remain authoritative for host access and forwarding policy.
