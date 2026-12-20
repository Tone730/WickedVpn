# Wicked VPN — C2 and network threat detection

Status: product/security design. Detection, blocking, threat-intelligence ingestion, and Windows telemetry are **not implemented**. This document is an acceptance contract, not a claim that Wicked currently detects malware.

## Goal

Add an opt-in-by-default-on protection layer that can identify likely command-and-control (C2) communications and other malicious network destinations, explain the evidence, and optionally block the connection. The feature must not turn Wicked into a TLS interception product or create a central browsing-history database.

## Detection layers

1. **DNS reputation (primary signal):** evaluate queried domains against signed, versioned threat-intelligence feeds and locally cached indicators. Match exact domains and carefully defined suffix rules; defend against feed poisoning, stale feeds, wildcard overblocking, and malformed IDNs. Do not upload users' DNS queries to Wicked.
2. **IP / network reputation:** evaluate remote IPs against locally cached indicators, known malicious infrastructure, and ASN/provider metadata. Treat shared hosting, CDNs, VPN exits, cloud ranges, and dynamic addresses as low-confidence context, not proof.
3. **Connection behavior (metadata only):** service-side flow metadata may identify repeated beacon-like timing, unusual connection bursts, or suspicious destination changes. Use bounded in-memory windows; do not retain per-user connection timelines. Do not inspect payloads or decrypt TLS.
4. **Endpoint attribution (Windows):** where supported and permissioned, correlate a suspicious flow to the local process using Windows Filtering Platform/ALE and process metadata. Keep PID/process path local. Never transmit process names, command lines, file paths, or user identifiers to Wicked servers. Process correlation must be clearly labelled unavailable when Windows does not provide reliable attribution.
5. **Optional local scan integration:** future integration with Windows Security / Microsoft Defender status and scan results can provide corroborating endpoint signals. Wicked must not claim to replace antivirus or perform a full malware scan unless a real scanning engine is integrated and validated.

## What "where it is coming from" means

For each alert, show the strongest available network origin information:
- domain and resolved remote IP (when available);
- IP version, port, protocol and direction;
- ASN and network/provider name;
- approximate country/region from an offline or privacy-reviewed GeoIP database;
- indicator/feed source, first/last-seen metadata supplied by the feed, and confidence;
- local process name and PID only when reliable local Windows attribution exists.

For an outbound C2 alert, this identifies the **remote destination infrastructure the device contacted**, not the human attacker, their physical location, or the malware's author. For inbound traffic, it can identify the observed remote source IP/network, with the same attribution limits. GeoIP is approximate and must never be presented as a person's location.

## Response policy

- Detection result states: Clean (no match; not a guarantee), Suspicious, Malicious, Unknown, and Scan unavailable.
- Explain why an alert fired and show confidence/evidence. Never label a destination malicious solely because of country, ASN, hosting provider, port, or one weak heuristic.
- User-selectable actions: alert only, ask before blocking, or block high-confidence matches. Critical/high-confidence block policy should be explicit and reversible.
- Blocking must be enforced by the privileged service using tested WFP rules, not by renderer code or DNS-only UI logic. Until persistent WFP enforcement is implemented and validated, Wicked must not claim it can block C2 traffic.
- Preserve safe recovery: allowlist entries are scoped, visible, revocable, and never silently bypass the VPN kill switch.
- Fail safely if feeds expire, signatures fail, clock is wrong, or scanning is unavailable. Display degraded status; never silently report "protected."

## Privacy and data handling

- Threat-intelligence feeds are downloaded by the service and verified locally. Prefer public, signed feeds and locally stored indicator sets.
- DNS names, destination IPs, process metadata and alert evidence remain on-device by default.
- No payload capture, TLS interception, custom root CA, packet-content logging, or upload of browsing/DNS history.
- No account-linked security telemetry. If users explicitly opt in to share a detection sample, show exactly what will be sent, redact local identifiers, and obtain separate consent.
- Use bounded in-memory flow windows; clear them on expiry and service stop. Do not persist raw flow events.
- Persist only user-visible alert summaries if enabled, with configurable short retention and a local clear-all control. Avoid account identifiers and source-IP/account correlation.
- Threat-feed provider requests may reveal the device's network address to that provider; document providers and minimize direct per-indicator lookups by using bulk feed downloads.

## Architecture and trust boundaries

- A new service-owned ThreatDetection component consumes DNS/flow events and verified feed snapshots.
- A feed updater verifies signatures, schema, size, freshness, rollback and publisher identity before atomically activating a snapshot.
- A deterministic local matcher returns indicator, source, confidence and expiry; behavior heuristics are supplemental and explainable.
- WFP enforcement is a separate policy decision and remains disabled until the persistent kill switch and threat-block rules are tested together.
- The renderer receives sanitized alert DTOs only. No raw packet data, feed secrets, privileged handles, or mutable policy objects cross IPC.
- Tests must cover false positives, shared CDN/IP behavior, IPv4/IPv6, DNS-over-HTTPS limitations, encrypted DNS, VPN reconnects, feed tampering/expiry/rollback, service crash/reboot, clock skew, and log/telemetry privacy.

## Known limits

- DNS-over-HTTPS/TLS and hard-coded IP connections can reduce domain visibility. Wicked must not claim complete C2 detection.
- A VPN cannot reliably identify the person operating a C2 server. IP geolocation identifies an approximate network registration/hosting location, not a physical attacker.
- A VPN tunnel alone cannot inspect all endpoint activity. Endpoint process attribution requires a Windows endpoint sensor and permissions.
- C2 infrastructure rotates quickly; feeds can be incomplete or wrong. False positives and false negatives are unavoidable.
- Detection cannot substitute for endpoint protection, patching, or incident response.

## Release gates

Do not expose a "C2 protected" badge until:
- signed feed ingestion and rollback tests pass;
- deterministic matching and false-positive regression tests exist;
- Windows DNS and WFP/ALE flow collection is validated on supported Windows versions;
- process attribution and metadata retention are privacy-reviewed;
- blocking is enforced by service-owned WFP policy and survives UI exit, service crash and reboot;
- DNS/IPv6 and VPN leak tests pass with threat blocking enabled;
- an independent security review validates the design and published claims.
