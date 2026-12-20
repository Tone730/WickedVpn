# WICKED VPN roadmap

Product rule: **Simple by default. Advanced when requested.** Ship fewer features, but make every shipped feature reliable and understandable.

## 1. Friendly first connection

Location, transport and gaming requirements: [Locations, transports and gaming performance](LOCATIONS_TRANSPORTS_AND_GAMING.md). The current location rows are illustrative only; real server locations and connection choices must not appear available until deployed and health-checked.
- [x] Desktop shell and visual foundation
- [x] Simple / Advanced mode entry point
- [ ] Replace sample directory with a real, provisioned server catalog
- [ ] Automatic server selection based on measured health and latency
- [ ] One-click connect / disconnect with clear service-backed status
- [ ] First-run setup and plain-language diagnostics

## 2. Reliable Windows core
- [x] Windows service host and local named-pipe bridge
- [x] First VpnHood / WinTun adapter scaffold
- [ ] Verify and compile the adapter against pinned package versions
- [ ] Service lifecycle, cancellation and cleanup tests
- [x] DPAPI-backed machine credential-vault prototype (implementation only; Windows validation pending)
- [ ] Harden and validate vault ACLs, atomic writes, reparse-point defenses and supported Windows behavior
- [ ] Implement production device-credential rotation and authenticated IPC provisioning
- [ ] Installer provisions service, driver and permissions safely

## 3. Real protection

Implementation contract: [Windows WFP kill switch](WINDOWS_WFP_KILL_SWITCH.md). The contract is documented; native WFP enforcement remains unimplemented and the connection gate must stay closed.
- [ ] Service-owned persistent Windows Filtering Platform kill switch
- [ ] Fail-closed policy survives UI exit, service crash and reboot
- [ ] DNS and IPv6 leak prevention
- [ ] Network-change recovery and safe reconnect
- [ ] Evidence-backed protection status and diagnostics

## 4. Advanced mode
- [ ] Proxy runtime and secure profile import
- [ ] Split tunneling and routing controls
- [ ] DNS resolver controls and diagnostics
- [ ] Local, non-identifying diagnostics and aggregate performance metrics only; never retain user activity, destination history or per-user connection timelines
- [ ] Additional engines only after clear user need, licensing review and automated tests

## 5. Privacy-first accounts and no-activity-logs
- [ ] Anonymous random account-number creation with no required personal details
- [ ] Separate authentication secret and user-held recovery code
- [ ] Device-scoped revocable credentials and secure local IPC provisioning
- [ ] Separate account entitlement, payment references, and VPN session infrastructure
- [ ] No retained browsing, DNS, destination, source-IP/account correlation, or per-user connection history
- [ ] Privacy-safe logs, aggregate metrics, scrubbed opt-in diagnostics, and tested retention/deletion
- [ ] No advertising trackers, session replay, or third-party behavioral analytics
- [ ] Publish accurate privacy policy, subprocessors, retention periods, and independent audit findings

See [Privacy and account model](PRIVACY_AND_ACCOUNT_MODEL.md) and [Privacy verification gates](PRIVACY_VERIFICATION_GATES.md).

## 6. C2 and network threat protection
- [ ] Signed, versioned threat-intelligence feed ingestion with freshness, rollback and tamper checks
- [ ] Local DNS/domain and remote-IP reputation matching; no upload of DNS or browsing history
- [ ] Explainable alerts with domain, remote IP, port/protocol, ASN/provider, approximate GeoIP and confidence
- [ ] Windows WFP/ALE process attribution where reliable, kept local to the device
- [ ] Bounded in-memory behavior signals for beacon-like patterns; no payload inspection or TLS interception
- [ ] Service-owned WFP blocking for high-confidence C2 indicators, gated on persistent kill-switch validation
- [ ] False-positive, encrypted-DNS, IPv4/IPv6, crash/reboot and privacy-retention tests

See [C2 and network threat detection](THREAT_DETECTION_AND_C2.md). Detection and blocking are not implemented yet; no protection badge until release gates pass.

## 7. DDoS resilience and abuse protection
- [ ] Contract and verify upstream DDoS scrubbing coverage for VPN gateway public endpoints
- [ ] Hide subscriber IP from destinations through verified full-tunnel IPv4/IPv6 routing, protected DNS, and no direct-path leaks.
- [ ] Ensure public VPN ingress terminates at a DDoS mitigation edge; keep gateway origins private or allowlisted to authenticated edge traffic only.
- [ ] Evaluate Layer 4 UDP/TCP proxying, Anycast scrubbing, private IPsec/GRE handoff, and multi-provider/multi-region ingress against the actual VpnHood transport.
- [ ] Complete provider due diligence for Cloudflare Spectrum/Magic Transit, AWS Shield on supported resources, OVHcloud Anti-DDoS/VAC, and specialist carrier scrubbing; select only after an authorized proof-of-concept.
- [ ] Rotate any origin address exposed before edge cutover and audit DNS, IPv6, management, monitoring, and certificate/public metadata for bypass leaks.
- [ ] Isolate VPN data plane from account, control-plane, update and management services
- [ ] Add edge/API rate limits, request budgets, bounded concurrency and circuit breakers
- [ ] Harden UDP/QUIC admission and TCP connection handling against resource-exhaustion floods
- [ ] Add gateway/region health steering, controlled drain and provider failover
- [ ] Implement service-owned deny-by-default inbound WFP policy for client-side unsolicited traffic
- [ ] Add aggregate attack telemetry and incident runbooks without retaining browsing or destination history
- [ ] Run authorized flood, resilience, recovery and privacy validation before launch

See [DDoS resilience and abuse protection](DDOS_PROTECTION.md). No DDoS mitigation is currently deployed. A full-tunnel VPN should expose Wicked's egress IP to destinations instead of the subscriber IP, but the access ISP still sees the VPN ingress endpoint and encrypted tunnel metadata. A VPN client cannot prevent attacks that saturate a user's ISP link or guarantee protection for unrelated websites and game servers.

## 8. Release quality
- [ ] Automated UI, IPC and service tests
- [ ] Windows 10/11 compatibility matrix
- [ ] Signed installer and signed update pipeline
- [ ] Accessibility, keyboard navigation and responsive layouts
- [ ] Independent security and leak testing

## Release gate
Never claim a VPN connection, kill switch, DNS protection or privacy protection unless the privileged service confirms the state and the behavior has passed repeatable Windows tests.
