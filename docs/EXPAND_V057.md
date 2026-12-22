# v0.5.7 expansion
Wired: system-wide Windows user proxy (service HKCU save/restore, local
ports only, OFF default, apps ignoring system proxy not covered);
split-tunnel per-app rules validated + staged via IPC (WFP enforcement
experimental/proof-gated, consent required, staged != enforced);
multi-hop chain builders (Tor via SOCKS5 torrc, Xray dialerProxy);
profiles import/export secrets stripped; scheduled connect OFF default;
bandwidth budget math (warn only, no OS throttle claim); DNSCrypt
blocked-names builder; crash-recovery state; update channels;
kill-switch proof verdict (PASS only when all steps measured on Windows);
8 own-region pins labeled not-live; own-proxy server pack
(server/own-proxy). Guide/honest: TUN/tun2socks GPL engines not bundled
in sellable app; proxy != full-device until IP-move health check passes.
Unproven on John's PC until install + handshake + IP pin move.
