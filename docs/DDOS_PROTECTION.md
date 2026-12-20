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
