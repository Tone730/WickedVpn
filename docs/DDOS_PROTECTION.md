# Wicked VPN — DDoS resilience and abuse protection

Status: architecture and release requirements only. No DDoS mitigation is currently implemented or deployed. This document must not be read as a claim that Wicked can currently absorb or stop an attack.

## Scope: what Wicked can and cannot protect

DDoS is primarily a capacity and network-edge problem. A Windows VPN client cannot stop a volumetric attack against a remote website, and tunnelling traffic does not make an attack disappear. Wicked needs protection at two distinct boundaries:

1. **Wicked infrastructure:** protect VPN gateways, public endpoints, account/control-plane APIs, DNS infrastructure and update services from volumetric, protocol, and application-layer floods.
2. **The user's device and tunnel:** reduce unsolicited inbound exposure and prevent the device from accepting unexpected inbound sessions where the VPN/network model permits. This is not protection against attacks that saturate the user's ISP link before traffic reaches the device.

Never market this as universal DDoS immunity or promise that a VPN will protect every game server, website, or public IP from being attacked.

## Infrastructure edge protection (required before public launch)

- Contract upstream network providers with documented DDoS detection, traffic scrubbing and escalation capabilities. Confirm capacity, regions, response SLAs, and what metadata the provider processes.
- Use upstream scrubbing/Anycast or equivalent provider-edge mitigation for volumetric UDP, TCP SYN/ACK, reflection/amplification and mixed-protocol floods. Host-level firewalls alone cannot absorb a saturated transit link.
- Keep VPN data-plane gateways separate from account, billing, control-plane, update and administrative services. A flood against one plane must not automatically expose or exhaust the others.
- Place public APIs behind a managed edge/WAF with request-size limits, schema validation, connection/time budgets, per-route rate limits, bot/automation controls, and bounded concurrency.
- Protect UDP/QUIC endpoints with stateless validation or cookies before allocating expensive per-client state; enforce handshake, packet-size, retransmission and resource budgets.
- Apply SYN protection, connection tracking limits, backlog tuning and provider-supported mitigation for TCP services. Do not treat SYN cookies as sufficient for all attack types.
- Enforce per-gateway and per-region admission limits, queue bounds, circuit breakers and load shedding. Preserve capacity for established sessions and emergency management.
- Use health-based traffic steering and controlled drain/failover. Do not automatically send traffic to an unhealthy or unverified gateway.
- Keep administrative endpoints private, strongly authenticated, MFA-protected, and separately rate-limited. No management port should be exposed merely for convenience.
- Maintain an incident runbook, provider escalation contacts, attack telemetry, tabletop exercises and post-incident review.

## Client and tunnel protections

- Keep the default inbound policy deny-by-default. Permit only traffic required for established tunnel operation and explicitly supported features.
- Use service-owned WFP policy to block unsolicited inbound traffic and enforce connection state. Do not claim this is active until persistent WFP enforcement is implemented and tested.
- Bound local service queues, IPC request sizes, concurrent operations and parser work to reduce resource-exhaustion risk.
- Validate all control-plane and IPC inputs; apply deadlines, cancellation and bounded retries with jitter.
- Rate-limit local alert generation and avoid expensive repeated parsing of hostile inputs.
- Do not silently expose a device as a publicly reachable server. Port forwarding, if ever added, must be an explicit opt-in with clear risk disclosure and strict limits.
- If an upstream attack saturates the user's access link, Wicked cannot restore capacity that the ISP connection no longer has. Explain this accurately.

## Abuse and fairness controls

- Apply gateway-wide and anonymous device-scoped fair-use limits to prevent one session from exhausting shared resources. Avoid account-linked source-IP histories.
- Use short-lived, rotating admission tokens and cryptographic proof-of-work or challenge mechanisms only where justified; never impose expensive challenges on all normal users by default.
- Separate abuse response from traffic-content inspection. Do not inspect payloads or retain destination histories to police resource use.
- Prefer aggregate gateway health counters and short-lived operational metrics. Define retention and access controls for any security event metadata.
- Rate limits must be resilient to IPv4/IPv6 address rotation and shared NAT. Do not equate one IP address with one person or account.
- Provide a documented abuse-response and appeal process that minimizes retained personal data.

## Attack visibility and incident response

Operators need enough aggregate telemetry to distinguish an attack from normal demand:
- packets/bytes per second and protocol at gateway/edge level;
- concurrent handshakes, established sessions and queue pressure;
- CPU, memory, socket and adapter saturation;
- mitigation activation, dropped traffic totals, provider status and gateway health;
- aggregate regional impact and recovery time.

Do not retain raw packet payloads, browsing/DNS history, destination timelines or source-IP-to-account mappings. Short-lived source network metadata may be processed by upstream mitigation providers or transiently by gateways to deliver traffic and mitigate attacks; document those unavoidable boundaries and provider retention accurately. Never promise that no network metadata is processed.

User-facing status should distinguish: Normal, Mitigation active, Degraded, Gateway unavailable and Provider incident. Do not reveal sensitive mitigation thresholds or internal infrastructure details that would help an attacker.

## ISP identity shielding and client IP exposure

Wicked must distinguish three different addresses and threat boundaries:

1. **Subscriber/access IP:** the public IP assigned to the user's home/mobile connection. The user's ISP necessarily knows the subscriber and the traffic leaving that access link. A VPN cannot hide the subscriber identity or assigned address from the access ISP that carries the tunnel.
2. **VPN ingress IP:** the public address of the Wicked gateway the client connects to. The ISP can normally see this address, connection timing, duration, protocol characteristics and traffic volume. Encryption hides the inner destinations and contents when the tunnel and DNS routing are correct; it does not make the tunnel invisible.
3. **VPN egress IP:** the address remote websites and services normally see for traffic routed through Wicked. They should see this shared VPN egress address, not the user's access IP. Direct traffic, split-tunnel exceptions, DNS leaks, IPv6 leaks, WebRTC exposure, crashes before enforcement, or app-specific bypasses can disclose the user's real address.

### Required client-side privacy and anti-exposure controls

- Route all supported IPv4 and IPv6 internet traffic through the tunnel by default. Explicitly reject unsupported address families rather than silently bypassing the tunnel.
- Implement the persistent service-owned WFP kill switch before enabling Connect. It must block direct traffic during startup, tunnel negotiation, reconnect, network changes, service failure, sleep/resume and shutdown; permit only narrowly scoped tunnel bootstrap traffic and required local network services.
- Route DNS through the configured protected resolver inside the tunnel. Prevent fallback to ISP DNS and test Windows NRPT, browser DoH, IPv6 DNS, captive portal behavior and resolver changes. Explain that browser-selected DoH may use a third-party resolver even when it is encrypted.
- Disable or clearly disclose split tunneling until per-app policy is enforced and leak-tested. A split-tunnel exception intentionally reveals that app's direct network path to the ISP and destination.
- Test IPv4, IPv6, DNS, WebRTC and route behavior on real Windows 10/11 machines, including adapter removal, sleep/resume, Wi-Fi/Ethernet changes, DHCP renewal, IPv6 transition mechanisms, service crash and reboot.
- Do not expose the subscriber IP in renderer state, diagnostics, telemetry, support bundles or crash reports. Local diagnostics may show it only after an explicit user action and should redact it by default.
- Do not retain source-IP-to-account mappings. Gateways may transiently process source addresses to route packets and mitigate abuse; minimize memory lifetime and access, and document upstream provider handling.
- Never describe the user as anonymous to their ISP. Say accurately: websites should see the VPN egress address; the access ISP can still see the VPN endpoint and connection metadata.

### What an attacker can and cannot learn

A remote website or peer receiving traffic through a correctly enforced full tunnel should see a Wicked egress address, not the subscriber's ISP address. This does not protect a user's identity when they sign into an account, disclose identifying information, use direct network paths, or have previously exposed their IP.

If an attacker already knows the user's home IP, installing a VPN does not erase that knowledge or stop traffic from being sent toward the home access link. The user should contact their ISP about changing a compromised/doxxed dynamic IP or upstream mitigation. Wicked cannot stop a volumetric attack that saturates the ISP access circuit before traffic reaches the VPN tunnel.

Multi-hop routing can separate the entry gateway that sees the subscriber IP from the exit gateway that sees destination traffic, but it adds latency, cost and operational complexity. It does not hide the VPN connection from the ISP, does not itself mitigate DDoS, and is not a substitute for a protected gateway. Treat it as a later opt-in privacy feature, not a launch requirement.

## Origin shielding and gateway topology

The most important infrastructure rule is: **the publicly advertised address must terminate at the mitigation edge, not at an easily discovered origin gateway.**

- Put each public VPN ingress behind a provider that explicitly supports the required transport (UDP and/or TCP), ports, packet sizes and connection rates. HTTP CDN/WAF proxying alone is not a generic proxy for a VPN data plane.
- Where supported, use a Layer 4 reverse proxy or network-layer scrubbing service with Anycast distribution. Forward only validated/clean traffic over a private network, GRE or IPsec tunnel to private gateway addresses.
- Keep origin gateway addresses private where possible. Otherwise, replace exposed origin addresses after cutover and enforce provider-edge-only ingress with host and cloud firewalls. Verify that no alternate hostname, stale DNS record, monitoring endpoint, mail record, IPv6 address, or management service reveals a bypass path.
- Do not publish origin IPs in client configuration, public DNS, error pages, certificate transparency metadata where avoidable, package metadata, status pages, or public monitoring endpoints. Clients should connect to stable protected ingress addresses or names.
- Separate management, account, billing, update, DNS and VPN data-plane networks. Management access must use private authenticated channels and never share the public VPN listener.
- Use per-region protected ingress and multiple independent gateway capacity pools. A second provider is useful only if its IP space, upstream routes and mitigation are genuinely independent; multiple VMs at one provider are not provider diversity.
- Ensure health checks and failover do not route users directly to an unprotected origin. Emergency failover must preserve the same admission and privacy policy.
- Treat provider source-IP forwarding headers as untrusted unless cryptographically or network-layer authenticated. Do not let arbitrary clients spoof an original source address in a proxy header.
- Keep a tested origin-rotation procedure. Rotation without closing the old route, DNS, firewall and telemetry leaks is not origin protection.

## Additional DDoS defense layers to evaluate

1. **Provider-edge scrubbing / Anycast:** preferred for volumetric and protocol floods because filtering occurs before traffic consumes the origin access link. Require written coverage for the exact prefixes, protocols, regions, attack classes, mitigation capacity, escalation SLA and false-positive handling.
2. **Layer 4 reverse proxy:** evaluate TCP/UDP proxying for VPN transport, with state validation, connection limits and origin concealment. Validate protocol compatibility, MTU/fragmentation, source attribution, throughput, latency and failover under load.
3. **Private origin over tunnel:** use private network connectivity or authenticated IPsec/GRE handoff from the mitigation edge to the origin. GRE provides encapsulation, not encryption; use IPsec or another authenticated encrypted underlay over untrusted networks.
4. **Multi-provider / multi-region ingress:** diversify transit and mitigation providers, advertise only protected addresses, and use health-based steering. Do not assume DNS failover helps when an attack is saturating a shared upstream path or when the origin IP is already known.
5. **Stateless admission:** for UDP-based transports, avoid allocating expensive per-client state before address validation or a valid cryptographic handshake. Enforce packet-size, handshake, retransmission and per-source/resource budgets without breaking legitimate NAT users.
6. **Protocol-aware filtering:** discard malformed, impossible or unexpected packets at the edge; use TCP SYN proxy/cookies where the provider supports them; rate-limit expensive control-plane operations separately from established data-plane sessions.
7. **Capacity isolation and graceful degradation:** reserve headroom, bound queues and worker pools, apply circuit breakers, shed unauthenticated work first, and keep account/control-plane services isolated from VPN packet processing.
8. **DNS resilience:** use redundant authoritative DNS and protected resolvers; avoid publishing origin records. DNS failover is not a replacement for network-layer scrubbing and cannot conceal an already known origin IP.
9. **Operational response:** maintain provider escalation contacts, runbooks, attack-state dashboards, protected emergency access and post-incident review. Alert on pps/bps, protocol mix, handshake failures, session establishment, drops, CPU, memory, queue depth, packet loss and region health.
10. **Independent validation:** conduct provider-approved, authorized load and failover exercises. Measure clean-traffic preservation and recovery, not just the volume of dropped packets.

### Provider evaluation shortlist (not a selection or deployment)

- **Cloudflare Spectrum / Magic Transit:** Spectrum is relevant to TCP/UDP Layer 4 proxying and origin concealment; Magic Transit is relevant to protecting routed IP prefixes using Anycast and tunnel handoff. Verify the required plan and product entitlement: current Spectrum documentation lists UDP/TCP IP-origin support as Enterprise-only, with limited Worker-origin options on some lower plans. A standard HTTP proxy is not sufficient for a VPN gateway.
- **AWS Shield / Shield Advanced:** relevant when gateways and front doors use supported AWS resources. Map every required resource type and IP family before choosing it; Shield Advanced protects only explicitly supported/associated resources, and current AWS documentation lists IPv4 support for the protected resource list. It is not a blanket shield for arbitrary infrastructure.
- **OVHcloud Anti-DDoS / VAC:** relevant for dedicated or hosted gateway capacity where the exact product includes automatic scrubbing. OVHcloud documents UDP/TCP and other protocol mitigations and specifically provides traffic profiles for network-intensive services such as VPNs. Confirm region, capacity, profile compatibility, route behavior and support response in a proof-of-concept.
- **Other carrier or specialist scrubbing providers:** evaluate only with a written network diagram, protected-prefix ownership/announcement method, UDP/TCP coverage, clean-traffic handoff, 24/7 escalation, capacity evidence, pricing under attack and independent test results.

No provider is selected, contracted or deployed for Wicked at this stage. Provider marketing claims are not a substitute for testing the exact VPN protocol and deployment.

## Validation and release gates

- Obtain written upstream DDoS mitigation coverage and verify the actual protected prefixes/endpoints.
- Run controlled, authorized load and resilience tests in a provider-approved environment; never test against third-party systems.
- Test UDP/QUIC handshake floods, TCP connection floods, HTTP/API request floods, slow clients, malformed requests, queue exhaustion and resource exhaustion.
- Verify rate limits, bounded memory/CPU, circuit breakers, graceful degradation, session preservation and regional failover.
- Confirm that control-plane, auth, update and management services remain isolated during a gateway incident.
- Test WFP inbound policy across IPv4/IPv6, sleep/resume, reconnect, service crash and reboot before claiming client-side inbound protection.
- Review privacy, provider data processing, retention and incident access controls before launch.
- Publish only the mitigation capabilities actually contracted, deployed and independently tested.

## Honest limitations

- No software running on a saturated endpoint or access link can guarantee availability.
- DDoS mitigation is dependent on upstream provider capacity, routing and response.
- A VPN can change the visible public egress address, but it does not guarantee that a remote service cannot be attacked or that the attacker can be identified.
- IP geolocation and packet source addresses do not establish the identity or physical location of an attacker; spoofing, relays, botnets, NAT and compromised hosts complicate attribution.
- Detection is not mitigation. An alert or traffic counter alone does not mean the attack was stopped.
