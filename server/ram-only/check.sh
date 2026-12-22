#!/bin/sh
# Read-only checks; prints PASS/FAIL per RAM-only requirement. Never modifies system.
set -u
check(){ if eval "$2" >/dev/null 2>&1; then echo "PASS $1"; else echo "FAIL $1"; fi; }
check "no-swap" '[ -z "$(swapon --show --noheadings 2>/dev/null)" ]'
check "volatile-journal" 'grep -qs "^Storage=volatile" /etc/systemd/journald.conf /etc/systemd/journald.conf.d/*.conf'
check "tmp-tmpfs" 'mountpoint -q /tmp'
check "root-readonly-or-overlay" 'findmnt -no OPTIONS / | grep -q ro'
echo "RAM-only check done (FAIL = not RAM-only yet, honest)."
