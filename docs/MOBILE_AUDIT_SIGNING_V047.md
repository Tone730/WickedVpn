# v0.4.7 — Mobile, audit, signing, performance, protection
- PWA companion upgraded (manifest id/shortcuts/categories, SW v3 cache cleanup). PWA cannot tunnel — native Android (VpnService) / iOS (NetworkExtension+WireGuardKit) are the tunnel apps; both need John's store/developer accounts + VPN entitlement/data-safety review.
- Audit readiness scored on evidence only; independent audit NOT done. Freeze scope, SBOM, threat model, incident plan before paying an auditor.
- Signing: Azure Trusted Signing cheapest for Windows; OV/EV alternatives; macOS notarization; Android key custody. Unsigned = SmartScreen warning today.
- Performance budgets (bundle/startup/idle CPU/poll) + adaptive polling; unmeasured = no pass claimed.
- Protection helpers: CSP check, clipboard auto-clear (30s when enabled), auto-lock decision (OFF default in UI wiring to come).
