# WICKED VPN — Privacy Verification and Release Gates

This checklist converts the privacy-first account model into implementation and test requirements. A checkbox is not complete until code, automated tests, operational configuration, and review evidence exist.

## 1. Anonymous account creation

- [ ] Generate account identifiers with a cryptographically secure random number generator; use at least 128 bits of entropy.
- [ ] Account identifiers are not derived from email, phone, name, Windows identity, hardware identifiers, IP addresses, or payment references.
- [ ] Account creation requires no email, phone, real name, postal address, date of birth, social login, or contact-book access.
- [ ] Authentication uses a separate high-entropy secret or challenge-based credential; the public account number alone is never sufficient to authenticate.
- [ ] Recovery codes are generated with a cryptographically secure random generator, shown once, and never recoverable by support.
- [ ] Rate limits do not require permanent source-IP-to-account histories.
- [ ] Account enumeration is prevented; authentication errors do not reveal whether an account exists.
- [ ] Device credentials are random, scoped, revocable, and not derived from hardware fingerprints.

## 2. Data minimization and separation

- [ ] Account database stores only random account ID, authentication verifier/public-key material, entitlement state, and narrowly justified security state.
- [ ] Payment processor references are stored separately from VPN session infrastructure.
- [ ] No table, event stream, analytics system, or log can join account ID + source IP + session timestamp + exit server.
- [ ] No per-account connection timeline, source-IP history, destination history, DNS history, traffic volume history, or exit-IP history is retained.
- [ ] No browsing history, DNS query history, packet contents, or traffic inspection is collected.
- [ ] Temporary routing metadata is held only as long as needed to operate an active session and is discarded after use.
- [ ] Any exceptional security data has a written purpose, access policy, retention deadline, and deletion test before it is enabled.

## 3. Logging and observability

- [ ] Application and service logs never include account IDs, access keys, authentication tokens, recovery codes, full IP addresses, DNS names, destination addresses, or user file paths.
- [ ] Backend, reverse proxy, CDN, load balancer, database, DNS, monitoring, and hosting logs are configured and tested against the same privacy requirements.
- [ ] Default logs contain operational health only, not per-user activity.
- [ ] Metrics are aggregated and cannot be used to reconstruct an individual session.
- [ ] Crash reporting is disabled by default or limited to privacy-reviewed, scrubbed operational diagnostics.
- [ ] Optional diagnostics require explicit opt-in and a preview before upload.
- [ ] Automated secret-scanning tests inject synthetic credentials and identifiers, then assert they do not appear in captured logs.
- [ ] Retention and deletion jobs are automated, monitored, and tested.

## 4. Client and website

- [ ] No advertising SDK, marketing pixel, session replay, cross-app tracker, or third-party behavioral analytics is bundled.
- [ ] No personal information is requested by the installer or first-run flow.
- [ ] No Windows username, machine name, serial number, MAC address, or installed-software inventory is transmitted for identity or analytics.
- [ ] Update checks do not include account identifiers or persistent device identifiers unless strictly necessary and documented.
- [ ] Privacy policy and website explain unavoidable infrastructure/payment-provider processing and actual retention periods.
- [ ] Support tooling cannot search users by browsing activity or VPN destination.

## 5. Credentials and local service boundary

- [ ] Desktop app never receives or logs the VpnHood operator credential.
- [ ] Production backend issues or brokers revocable device-scoped credentials; no shared operator key is shipped in the client.
- [ ] Credential provisioning uses authenticated, authorized local IPC and never command-line arguments, environment variables, or clipboard instructions.
- [ ] Windows service stores credentials in the protected vault and supports rotation/revocation.
- [ ] Vault ACL, DPAPI behavior, file replacement, reparse-point handling, recovery, and service identity are verified on supported Windows versions.
- [ ] User-facing setup does not require PowerShell or manual access-key entry.

## 6. Payments and legal boundaries

- [ ] Account creation remains possible without supplying personal details.
- [ ] Available payment methods and the information each payment provider receives are clearly disclosed before purchase.
- [ ] Payment records are not joined to VPN session/activity records.
- [ ] Financial, tax, fraud-prevention, and legal retention obligations are documented with qualified counsel.
- [ ] The privacy policy does not promise deletion of records that must legally be retained by a payment provider or other independent processor.

## 7. Independent verification

- [ ] Threat model covers account enumeration, credential theft, insider access, infrastructure compromise, correlation, and legal requests.
- [ ] Independent security and privacy review completed before public no-activity-logs claims.
- [ ] External audit scope, date, findings, and remediation status are published accurately.
- [ ] Infrastructure and subprocessor list is public and current.
- [ ] Privacy claims match observed behavior in production, not just source-code intent.

## Release language

Until all relevant controls are implemented and verified, describe these items as design requirements or work in progress. Do not claim "untraceable", "zero data ever processed", "no logs" or "anonymous" as a verified product fact solely because the UI asks for no email address.

The defensible target is: anonymous account creation with no required personal details, no retained VPN activity logs, strict separation of account/payment/session systems, minimal transient processing, and transparent disclosure of unavoidable third-party processing.
