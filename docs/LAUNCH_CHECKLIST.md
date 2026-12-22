# Wicked VPN — Launch Checklist (complete)

Goal: free first, prove it beats John's $5/mo Mullvad, then sell and
reinvest sales into servers (and, if it takes off, upgrading the Muse
plan from project revenue — John's stated plan).

## ✅ Done in repo
- [x] Windows EXE build (NSIS + portable) via GitHub Actions
- [x] Black-screen fix, crash screen, EN/ES, themes, accessibility
- [x] Own/home WireGuard tunnel, handshake-verified, no fake connect
- [x] Home-server generator: QR, multi-peer, revoke/rotate, DDNS
- [x] Leak/DNS/speed tools, benchmark vs paid VPN checklist
- [x] Backend: anonymous accounts, plans, device limits, referrals, admin
- [x] Landing page + pricing (site/), checkout placeholders (site/config.js)
- [x] Legal drafts: Terms, Privacy, Refund, Abuse, License note
- [x] Server pack + one-click deploy + docker-compose (backend)

## 🔴 Blockers before charging anyone
- [ ] Install v0.2.6 EXE on John's PC, UI renders, home tunnel connects
- [ ] Kill switch proven on Windows (WFP) — currently gated OFF
- [ ] First real server (home PC port-forward, or ~$5/mo VPS w/ anti-DDoS)
- [ ] Benchmark passes vs Mullvad (speed/leak/reconnect) — keep Mullvad until then
- [ ] Backend on real hosting + database (in-memory resets today)
- [ ] Stripe/PayPal accounts, real checkout links in site/config.js, webhook → plan grant
- [ ] Lawyer review of legal drafts; choose license
- [ ] Code-signing certificate (SmartScreen warning until then)
- [ ] Domain + TLS for landing/backend; support email/channel
- [ ] Abuse handling process tested (report → suspend)

## 🟡 Growth, funded by first sales
- [ ] More city servers (each = one VPS), multi-hop pairs
- [ ] Residential node program (consenting operators, caps, payouts)
- [ ] Android/iOS apps, browser extension
- [ ] Independent security audit, transparency report
- [ ] Referral rewards switched on (recorded already, none promised)
- [ ] Upgrade Muse plan from project revenue if it takes off

## Rules that never change
- No fake locations, speeds, users, or sales claims.
- Automation toggles OFF by default. No logging browsing/traffic.
- Free tier stays real (home-server mode), not a crippled demo.
