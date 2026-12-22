# RAM-only server mode (design)
Boot signed read-only image; tmpfs only; no swap; volatile journal; WireGuard keys generated in RAM per boot and published via signed directory; reboot on config change. Nothing user-related persists. Unproven until a real server runs it — see docs/AUDIT_AND_RAM_ONLY.md.
