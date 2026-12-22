# Wicked VPN backend
Zero-dependency Node: anonymous 16-digit accounts (hash stored, personal
fields rejected), plans/trials, admin, security alerts, payments webhooks,
assigned-server connect + port forwarding. Run: `node index.mjs`.
Required env for real use: ADMIN_TOKEN, DATA_FILE (persistence),
ACCESS_PRIVATE_KEY_B64 (stable token signing). See
server/deploy/.env.example and docs/FULL_USE_GUIDE.md.
Deploy: one-click.sh (systemd), docker-compose (persistent volume),
Render free (render.yaml; grants reset on free tier — beta only).
Health: GET /health · Directory: GET /directory · Transparency:
GET /transparency · Canary: GET /warrant-canary.
