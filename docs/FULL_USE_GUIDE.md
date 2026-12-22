# Wicked VPN — Full-Use Guide (v0.4.3)

Goal: actually use it free, prove it vs Mullvad ($5/mo), then sell and
reinvest. The in-app wizard (Settings → Full-use setup) checks each step
for real — green only when proven.

## Path A — Free today, no server (own use)
1. Install the EXE (GitHub Actions → WickedVpn-Setup artifact).
2. Free Proton/Windscribe/hide.me account → download WireGuard config →
   Settings → Free routes → import → connect → Overview → Check my IP.
   Pin moves = IP hidden. Third-party free = own use only, never sellable.
3. Or Home server: generate configs in-app, port-forward UDP 51820,
   phone/other PC connects through your home IP (residential).

## Path B — Your own VPN (sellable)
1. **Backend:** on a VPS/home Linux box:
   `sudo bash server/deploy/one-click.sh` — installs WireGuard + backend
   systemd service + peer-sync cron + daily backup, generates ADMIN_TOKEN
   into `/etc/wicked-vpn/backend.env` (chmod 600, never printed).
   Or backend-only: `server/deploy/docker-compose.yml` + `.env`
   (copy `.env.example`), or Render free (`server/backend/render.yaml`,
   grants reset on free tier — beta only).
2. **HTTPS:** point a domain at the box, use `server/deploy/Caddyfile.example`.
   Plain http leaks account numbers — testing only.
3. **First server:** Admin panel (`site/admin.html`, backend URL + token) →
   Servers → add host (public IP/DDNS), port 51820, city/country (real),
   WireGuard **public** key from the server. Directory goes real.
4. **Account:** app → generate 16-digit account (no personal data) →
   Admin → Users → approve + grant Free/plan/trial.
5. **Connect:** Settings → Real tunnel → backend URL + account → Connect.
   Handshake-verified; then Check my IP — pin must move to the server.
6. **Benchmark vs Mullvad** (docs/BENCHMARK_VS_PAID.md). Keep Mullvad
   until speed/leak/reconnect all pass on John's PC.

## Error states (app says these plainly)
Pending → admin approves. Denied/revoked → only admin restores, no
workaround. No server → add one or use Path A. No handshake → UDP
port-forward/firewall + wait ~1 min for peer-sync. Locked out → wait or
Admin → Security unlock. Backend unreachable → URL/deploy/free-tier sleep.

## Still gated / not proven
Kill switch (WFP) until Windows proof passes — connect works, drop may
leak. Code signing (SmartScreen warning). Payments off until Stripe/PayPal
env + checkout links + lawyer review. No real locations until Path B step 3.
