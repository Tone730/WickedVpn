// Zero-dependency HTTP server. Deploy free: Render/Railway/Replit/Fly
// (see README.md — free tiers sleep and storage resets; beta only).
import { createServer } from "node:http";
import { createStore, createAccount, verifyAccount, health, SAMPLE_DIRECTORY, makeRateLimiter, PLANS, registerDevice, removeDevice, referralCode, applyReferral, adminAuthorized, adminStats, adminSetPlan } from "./core.mjs";

const store = createStore();
const allow = makeRateLimiter();
const port = Number(process.env.PORT || 8080);

function send(res, code, body) {
  res.writeHead(code, { "content-type": "application/json",
    "access-control-allow-origin": "*", "access-control-allow-headers": "content-type",
    "access-control-allow-methods": "GET,POST,OPTIONS" });
  res.end(JSON.stringify(body));
}
const server = createServer((req, res) => {
  const ip = req.socket.remoteAddress || "unknown";
  if (!allow(ip)) return send(res, 429, { ok: false, error: "Too many requests — wait a minute." });
  if (req.method === "OPTIONS") return send(res, 204, {});
  const url = new URL(req.url, "http://localhost");
  if (req.method === "GET" && url.pathname === "/health") return send(res, 200, health(store));
  if (req.method === "GET" && url.pathname === "/directory")
    return send(res, 200, { ok: true, sample: true, locations: SAMPLE_DIRECTORY,
      note: "Sample directory — no real servers yet." });
  if (req.method === "GET" && url.pathname === "/plans")
    return send(res, 200, { ok:true, payments:"not-open", plans:Object.values(PLANS),
      note:"Planned pricing — nobody is charged until checkout + real locations are live." });
  if (req.method === "GET" && url.pathname === "/admin/stats") {
    if (!adminAuthorized(process.env.ADMIN_TOKEN, req.headers["x-admin-token"]))
      return send(res, 401, { ok:false, error:"Admin disabled or bad token." });
    return send(res, 200, adminStats(store));
  }
  if (req.method === "POST" && ["/account","/account/verify","/account/device","/account/device/remove","/account/referral","/admin/plan"].includes(url.pathname)) {
    let raw = "";
    req.on("data", c => { raw += c; if (raw.length > 4096) req.destroy(); });
    req.on("end", () => {
      if (url.pathname === "/account") return send(res, 201, { ok: true, ...createAccount(store) });
      let body = {}; try { body = JSON.parse(raw || "{}"); } catch { /* handled below */ }
      let result;
      if (url.pathname === "/account/device") result = registerDevice(store, body.accountNumber, body.deviceId);
      else if (url.pathname === "/account/device/remove") result = removeDevice(store, body.accountNumber, body.deviceId);
      else if (url.pathname === "/account/referral") result = body.code
        ? applyReferral(store, body.accountNumber, body.code)
        : (verifyAccount(store, body.accountNumber).ok
            ? { ok:true, code: referralCode(body.accountNumber) }
            : verifyAccount(store, body.accountNumber));
      else if (url.pathname === "/admin/plan") {
        if (!adminAuthorized(process.env.ADMIN_TOKEN, req.headers["x-admin-token"]))
          return send(res, 401, { ok:false, error:"Admin disabled or bad token." });
        result = adminSetPlan(store, body.accountNumber, body.plan);
      }
      else result = verifyAccount(store, body.accountNumber);
      return send(res, result.ok ? 200 : 400, result);
    });
    return;
  }
  return send(res, 404, { ok: false, error: "Not found." });
});
server.listen(port, () => console.log(`wicked-vpn-backend listening on ${port}`));
