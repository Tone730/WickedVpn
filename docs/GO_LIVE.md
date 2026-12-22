# Go-live: what is real now vs what needs servers/money
## Real now (this repo)
- Client UI, settings (all toggles off by default), WireGuard config
  import/validation (private key never stored by UI), anonymous account
  number generation, location directory (sample vs real import), latency
  probe to a real host, server pack ready to deploy.
## Needs John's server/money (in order)
1. One VPS (~$5/mo, host with Anti-DDoS, e.g. OVH) → run
   server/wireguard/install.sh → first REAL location, import client config.
2. Windows service: finish WFP kill switch + WireGuard/VpnHood tunnel,
   prove on John's PC (leak tests). Until then Connect stays gated.
3. More VPS cities = more locations. Multi-hop = 2+ servers.
4. Residential = node-operator network or wholesale contract (see
   server/residential-node/). No shortcut.
5. Backend for accounts/payments, signing cert, license choice, audits —
   before charging money.
## Honest limits
- No VPN makes you anonymous to your ISP; sites see the exit IP.
- DDoS: host scrubbing absorbs big attacks; our nftables only brakes small
  floods. A saturated home link cannot be fixed by any VPN.
- Speed: WireGuard + nearby server ≈ minimal loss; distance, server load,
  multihop and obfuscation cost speed.
