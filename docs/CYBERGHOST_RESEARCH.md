# CyberGhost research → Wicked v0.4.4 (original implementation)

Public feature descriptions reviewed 2026-12-22 (CyberGhost site/reviews).
No proprietary code, text, branding or server data copied — concepts only,
reimplemented in Wicked's own code with honest limits.

| CyberGhost feature (public) | Wicked version | Honest limit |
|---|---|---|
| Streaming / torrenting / gaming server lists | Task categories (`src/lib/categories.ts`, backend `category` pick): streaming/gaming/torrenting/general, ranked per task | Label ≠ unblock guarantee; no real servers yet, samples flagged |
| NoSpy servers (own Romanian datacenter, staff-only) | **Owner-operated** category: servers John owns/runs, RAM-only required | None exist until John provisions own hardware |
| Smart Rules (Wi-Fi secured/unsecured/saved, app launch, startup, launch-after-connect) | Smart rules engine, **OFF by default**, evaluate-only until shell events wired | Desktop shell must supply Wi-Fi/app events; rule logic tested |
| Exceptions (websites outside tunnel) | Exception rules with domain validation + loud real-IP warning | Bypass = deliberate leak; enforcement needs split-tunnel WFP proof |
| Privacy Guard (Windows/browser privacy settings in one place) | Privacy guard checklist + score; guidance only, never silently changes OS settings | User flips settings where shown |
| Token-based Dedicated IP (token deleted after redeem) | Backend one-time `WKD-…` tokens, hash-only storage, record deleted on redeem | Needs a real dedicated server/IP to assign |
| RAM-only, no-logs, transparency reports | Already in Wicked (v0.4.1 no-data pack) | Not audited; labeled as design statements |
| Content blocker (ads/trackers/malware DNS) | Already: DNS presets/blocklists direction | — |
| 7 devices, 100 countries | Not copied: Wicked plans Free 1 / Basic 5 / Pro 10; locations only when real | No fake country count, ever |
| No port forwarding (CyberGhost lacks it) | Wicked already has real port forwarding (v0.3.5) — advantage kept | Needs real server + sync cron |

Sources: cyberghostvpn.com feature pages and independent reviews
(SafetyDetectives, VPN Central) describing the features above.
