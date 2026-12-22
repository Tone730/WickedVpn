# Wicked VPN server pack (deploy-ready, not deployed)
One cheap VPS (1 vCPU/1GB, ~$5/mo) in a city = one real datacenter location.
Repeat per city. This is how Mullvad/IVPN locations exist: rented servers.
Residential exits are different: they need real home connections run by
consenting node operators (Mysterium model) — see ../residential-node/.
## Deploy (Debian/Ubuntu VPS, root)
1. Copy this folder to the VPS. 2. `bash install.sh` — installs WireGuard,
   nftables, fail2ban; generates server keys; writes /etc/wireguard/wg0.conf.
3. Add a client: `bash add-client.sh <name>` prints a client .conf to import
   in the app (Settings → Import WireGuard config).
4. Add the server to the app directory JSON (host, port 51820, kind
   "own-server" or "datacenter", sample:false).
## DDoS honesty
nftables rate-limits WireGuard handshakes and fail2ban bans SSH brute force.
That stops small floods and abuse — it cannot absorb a volumetric attack
that saturates the VPS link. Real DDoS protection = upstream scrubbing from
the host (e.g. OVH Anti-DDoS included on many plans, Cloudflare Spectrum/
Magic Transit paid). Pick a host with it before public launch. See
docs/DDOS_PROTECTION.md.
## Speed honesty
WireGuard is the fastest mainstream protocol (kernel, ChaCha20). Speed loss
comes from distance + server bandwidth, not the protocol. Nearby server +
uncongested VPS ≈ near line speed. Multi-hop/obfuscation cost speed — off
by default.
