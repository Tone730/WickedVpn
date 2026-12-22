# Wicked VPN backend (beta)
Zero-dependency Node: anonymous accounts (16-digit number, hash stored),
sample directory, /health. Run: `node index.mjs` (PORT env).
Free deploy: Render free web service (render.yaml in this folder),
Railway trial, Replit, Fly.io free allowance. Honest limits: free tiers
sleep, in-memory accounts RESET on restart, no payments, directory is
sample until real servers exist. Not for selling yet.
Endpoints: GET /health · GET /directory · POST /account · POST /account/verify {accountNumber}
