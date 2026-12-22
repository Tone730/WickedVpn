# WICKED VPN

<p align="center"><img src="public/logo.svg" alt="Wicked VPN logo" width="180"></p>

WICKED VPN is being built around one simple promise: **easy to use by default, powerful when you need it.**

The first release is Windows desktop first. The normal experience will be one clear connection screen, one-click connect/disconnect, and sensible automatic settings. Advanced networking tools will be available in Advanced mode rather than being forced on every user.

**Development status:** the desktop interface, Electron shell, Windows service foundation, named-pipe bridge and first VpnHood/WinTun adapter exist. This is not yet a production VPN. There are no verified production servers, persistent kill switch, validated credential-vault build, or confirmed live tunnel. The engine deliberately rejects connections until traffic enforcement is implemented and tested.

## The simpler product

### Simple mode — default
- One main connection screen.
- Choose a location or use automatic selection when real servers are available.
- Clear connection and protection status in plain language.
- Automatic safe defaults; no protocol or routing decisions required.
- A short security summary that never claims protection without service evidence.

### Advanced mode — optional
- Proxy profile management and imports.
- Protocol and routing controls as supported by the selected engine.
- Local, non-identifying diagnostics, DNS options, split tunneling and aggregate performance information. No browsing, DNS-query or destination history.
- Expert settings with clear explanations and safe reset paths.

Users should not need to understand VpnHood, WinTun, WFP, DNS routing or proxy protocols to connect.

## Privacy-first sign-in

WICKED VPN is designed around anonymous account numbers, inspired by Mullvad. Account creation must not require a name, email address, phone number, social login, or advertising identity. The target design excludes activity logs, DNS/browsing history, source-IP-to-account records, advertising trackers, and third-party analytics. Payments may involve separate providers that can receive billing information; those boundaries must be disclosed. This privacy model is a requirement, not a claim that the unfinished product already meets it. Anonymous account creation, backend authentication, payment separation, logging controls, retention automation, and independent review are not implemented yet. See [Privacy and account model](docs/PRIVACY_AND_ACCOUNT_MODEL.md).

## C2 and network threat protection

The security roadmap includes local command-and-control (C2) and malicious-destination detection. The intended design combines signed threat-intelligence feeds, local DNS/domain and IP reputation, explainable connection-behavior signals, and Windows process attribution where reliable. Alerts should show the observed remote domain/IP, port and protocol, ASN/provider, approximate network geolocation, evidence and confidence. That identifies the remote infrastructure a device contacted—not the human attacker or their physical location.

Detection must remain privacy-first: no TLS interception, payload inspection, uploaded DNS/browsing history, or account-linked flow timelines. Threat matching should happen locally; high-confidence blocking must be enforced by the privileged service through validated WFP policy. **This feature is planned, not implemented.** Wicked does not currently scan for or block C2 traffic. See [C2 and network threat detection](docs/THREAT_DETECTION_AND_C2.md).

## DDoS resilience

Wicked's roadmap includes layered DDoS resilience for its own VPN gateways and public services: upstream traffic scrubbing, isolated control-plane services, rate limits and resource budgets, hardened UDP/QUIC and TCP admission, health-based failover, and aggregate incident telemetry. The Windows client is also intended to use a service-owned deny-by-default inbound firewall policy once WFP enforcement is implemented and validated.

This does **not** mean a VPN can prevent attacks against every website or game server, or stop an attack that saturates a user's ISP link. No DDoS mitigation is currently deployed. Actual protection depends on contracted upstream capacity and tested infrastructure. See [DDoS resilience and abuse protection](docs/DDOS_PROTECTION.md).

## ISP IP exposure and gateway shielding

With a correctly enforced full-tunnel connection, websites and remote peers should see Wicked's VPN egress IP instead of the user's ISP-assigned public IP. The access ISP can still see the VPN ingress IP, connection timing, protocol characteristics and traffic volume; a VPN cannot hide the subscriber from the ISP carrying the tunnel. IPv4/IPv6 routing, DNS, WebRTC and crash/reconnect leak tests plus a persistent WFP kill switch are required before claiming that direct-path exposure is prevented.

Wicked's DDoS architecture will put public ingress behind a provider edge that supports the actual VPN transport (UDP/TCP), keep gateway origins private or edge-allowlisted, and separate VPN data plane from account and management services. Candidate approaches include Layer 4 proxying, Anycast scrubbing, private IPsec/GRE handoff, multi-region capacity and independent provider paths. Cloudflare Spectrum/Magic Transit, AWS Shield on supported resources, and OVHcloud Anti-DDoS/VAC are under evaluation only; no provider is selected or deployed. See [DDoS resilience and abuse protection](docs/DDOS_PROTECTION.md).

## Deliberate engineering simplification

- Start with **one supported VPN engine: VpnHood**. Do not bundle a dozen engines or expose protocol choices until the first engine is reliable.
- Keep the Windows service as the single owner of privileged networking, firewall policy and tunnel lifecycle.
- Keep the desktop UI as a small client of a stable local IPC contract.
- Add proxy support as an optional Advanced feature after secure credentials and real routing are ready.
- Add other engines only when a concrete user need and testable maintenance plan justify them.
- Prefer a small number of tested features over a long list of switches that do not work.

## Run locally

```powershell
npm ci
npm run desktop:dev
```

Build the interface:

```powershell
npm run build
```

Build the Windows installer on Windows:

```powershell
npm run desktop:dist
```

Requirements: Node.js 20.19+ or 22.12+, npm.

## Architecture

- React + TypeScript renderer.
- Electron desktop host with a narrow preload bridge.
- Wicked Core Windows service for privileged operations.
- VpnHood/WinTun as the first tunnel implementation.
- Windows Filtering Platform is the target for persistent fail-closed traffic enforcement.
- A service-only credential-provider boundary has a DPAPI-backed machine-protected file prototype with SYSTEM/Administrators ACLs and an elevated hidden-input provisioning mode. It has not yet been compiled or security-tested on Windows, so it is not a validated production vault.

## Current limitations

- Location entries in the UI are illustrative sample data, not real VPN servers.
- Proxy profiles are local metadata only; no proxy traffic is routed.
- Some preferences are local UI values and do not yet change Windows behavior.
- Persistent kill switch, DNS/IPv6 leak protection, Windows validation of the credential vault, signed updates and production installer validation are not complete.
- The current VPN engine is intentionally gated from connecting.
- No successful Windows build or live tunnel test is claimed.

## Windows service provisioning prototype

The service install/uninstall scripts below are developer packaging scaffolding, not a signed production installer. They do not install or validate WinTun or implement a kill switch.

**End users must not need PowerShell, an access key, or manual credential provisioning.** The `--provision-access-key` command is an internal development/operator bootstrap only; it is not part of the intended customer setup or onboarding flow. For a production release, Wicked must obtain or mint a device-scoped VpnHood credential through its account/licensing backend during normal app onboarding, then deliver it to the privileged service over the authenticated local IPC boundary and store it in the service-owned vault. The user should only install Wicked, sign in or activate their subscription, and press Connect.

The production onboarding/backend flow does not exist yet. The target is anonymous account-number sign-in with no required personal details, not email/password registration. Until it is implemented, there is no customer-ready way to supply a real VpnHood credential, and the engine remains blocked by the missing persistent kill switch. Do not ask customers to run the provisioning command or share operator access keys.

## Research references

- [VpnHood](https://github.com/vpnhood/VpnHood) — first engine candidate and Windows integration.
- [WireGuard for Windows](https://github.com/WireGuard/wireguard-windows) — service and tunnel lifecycle reference.
- [Mullvad VPN app](https://github.com/mullvad/mullvadvpn-app) — simple UI / privileged daemon separation.
- [sing-box](https://github.com/SagerNet/sing-box) — possible later advanced proxy integration.
- [Windows Filtering Platform](https://learn.microsoft.com/en-us/windows/win32/fwp/) — persistent OS-level enforcement research.

See [Security and engine research](docs/SECURITY_AND_ENGINE_RESEARCH.md) and [Product simplification](docs/PRODUCT_SIMPLIFICATION.md).

No project-wide license has been selected. Audit upstream licenses before bundling or copying code.


## Enhancement pack (v0.2.0)
WireGuard config import, protocol/DNS/multihop/obfuscation/split-tunnel/LAN/
port-forwarding/PSK/tracker settings (all off by default, enforcement needs
the service), anonymous account number, sample-vs-real location directory
(datacenter/residential/local/own-server), real latency probe, and a
deploy-ready WireGuard server pack with nftables/fail2ban hardening in
`server/`. Research + attribution: docs/OPEN_SOURCE_RESEARCH.md. What needs
servers/money to go live: docs/GO_LIVE.md. No tunnel is active yet.
