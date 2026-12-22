# Open-source VPN research — ideas reimplemented, code not copied
Researched 2026-12-22. Licenses matter: most clients below are GPL-3.0.
Copying their code would force Wicked VPN to GPL-3.0 too. We reimplement
ideas in our own code and credit them here. WireGuard itself (GPL-2.0
kernel / MIT userspace tools) is used as a protocol, not copied.
| Project | License | Ideas adopted (reimplemented) |
|---|---|---|
| Mullvad (mullvadvpn-app) | GPL-3.0 | Anonymous account number, WireGuard-first, multihop, quantum-resistant PSK, obfuscation modes (WG-over-TCP/Shadowsocks/QUIC/LWO), split tunnel, custom DNS, LAN access, content blockers, RAM-only server goal |
| Mysterium (node) | GPL-3.0 | Residential exits via consenting home node operators, WireGuard transport, per-GB operator payment concept, traffic-category controls |
| Amnezia (amnezia-client) | GPL-3.0 (AmneziaWG MIT) | Self-hosted server deploy pack, config import/export, obfuscated transports, split tunnel by app/site |
| IVPN | GPL-3.0 clients | Anonymous accounts, multihop, anti-tracker DNS, port forwarding with abuse controls |
| Proton VPN | GPL-3.0 clients | WireGuard/OpenVPN choice, kill switch UX, split tunnel, Secure Core (=multihop) concept |
| VpnHood | LGPL-2.1 | Current engine adapter; access-key model |
| WireGuard | GPL-2.0/MIT | Protocol, config format, PSK, AllowedIPs full-tunnel semantics |
| AirVPN (Eddie) | GPL-3.0 | Firewall "network lock" kill-switch concept, port forwarding |
Not adopted: DAITA-style cover traffic (bandwidth cost, server support),
crypto-token payments (complexity), copying any GPL code.
