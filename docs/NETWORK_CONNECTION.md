# Network connection v0.3.2

- CI bundles official WireGuard 1.1.1 `wireguard.exe`+`wg.exe` (MSI SHA-256 pinned, Authenticode verified, MIT) into `service/wireguard/` — no separate WireGuard app needed. Service prefers bundled, falls back to Program Files, never PATH.
- Status poll returns real `wg show dump` stats: handshake age, rx/tx, endpoint; stale handshake >180s faults honestly.
- Auto-reconnect toggle OFF by default, max 5 attempts, backoff to 30s.
- DNS set inside tunnel (IP literals), IPv6 `::/0` added when missing, keepalive 25.
- Kill switch ungates only after Windows proof harness PASS (still gated).
- Unproven: Windows install/handshake on John's PC.
