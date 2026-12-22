# Wicked VPN — Launch Checklist (audited v0.5.1 — completeness audit: docs/COMPLETE_AUDIT_V051.md)

Goal: free first, prove it beats John's $5/mo Mullvad, then sell and
reinvest sales into servers (and, if it takes off, upgrading the Muse
plan from project revenue — John's stated plan).
Full-use steps: docs/FULL_USE_GUIDE.md + in-app Settings → Full-use setup.

## ✅ Done in repo (through v0.5.1)
- [x] Windows EXE (NSIS + portable), logo everywhere, EN/ES, crash screen
- [x] Bundled WireGuard + Tor + Shadowsocks/Xray/Hysteria engines (pinned)
- [x] Real tunnel: assigned-server one-click, handshake-verified, leak audit,
      port forwarding (NAT sync), map with before/after IP pins
- [x] Home-server generator (QR/multi-peer/DDNS), free-routes importers
      (Proton/Windscribe/hide.me configs), backup fallback chain
- [x] Backend: anonymous numbered accounts (personal fields rejected),
      plans/trials/invites/groups, device limits, signed access tokens,
      deny kills token+peer+port-forward, security alerts/lockouts/honeypots
- [x] Full admin panel: users approve/deny/free/plans/trials, servers,
      revenue, CSV, 2FA, roles, backup/restore, support tickets
- [x] Payments webhooks (Stripe/PayPal verified) — OFF until env+links set
- [x] No-data pack: retention pruning, transparency, warrant canary,
      law-enforcement policy, legal drafts (lawyer-review labeled)
- [x] Deploy pack: one-click (systemd+cron+backup), docker-compose with
      persistent volume, Render blueprint, Caddy HTTPS example, env example
- [x] Full-use setup wizard with real checks + friendly error states
- [x] CyberGhost-style categories/smart rules (v0.4.4); OpenVPN + AmneziaWG
      bundled engines + IKEv2/SSTP native + gap list in-app (v0.4.5)
- [x] Kill-switch opt-in/diagnostics/benchmark (v0.4.6), mobile/audit/signing
      prep (v0.4.7), session guard (v0.4.8), quick connect (v0.4.9),
      milestone self-test (v0.5.0), completeness audit + stale-copy removal
      + launch-on-startup wired + backup fix (v0.5.1)

## 🔴 Blockers before charging anyone (John/real-world, not code)
- [ ] Install current EXE on John's PC, UI renders, tunnel connects, IP pin moves
- [ ] Backend deployed with ADMIN_TOKEN + DATA_FILE + ACCESS_PRIVATE_KEY_B64
- [ ] First real server added in Admin (home port-forward or ~$5/mo VPS)
- [ ] Kill switch proven on Windows (WFP) — currently gated OFF
- [ ] Benchmark passes vs Mullvad — keep Mullvad until then
- [ ] Stripe/PayPal accounts + checkout links + webhook secrets
- [ ] Lawyer review of legal drafts; operator identity/governing law filled
- [ ] Code-signing certificate (SmartScreen warning until then)
- [ ] Domain + TLS for backend/landing; support channel
- [ ] Abuse process tested live (report → suspend → peer removed)

## 🟡 Growth, funded by first sales
- [ ] More city servers, multi-hop pairs, residential node program
- [ ] Android/iOS apps, browser extension, independent audit
- [ ] Referral rewards on, anonymous payments (cash/Monero/vouchers)
- [ ] Upgrade Muse plan from project revenue if it takes off

## Rules that never change
- No fake locations, speeds, users, or sales claims.
- Automation toggles OFF by default. No logging browsing/traffic.
- Third-party free routes = own use only, never sellable.
