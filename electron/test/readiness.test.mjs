import test from "node:test"; import assert from "node:assert";
import { readFileSync, existsSync } from "node:fs";
import { SETUP_STEPS, readiness, validateBackendUrl, friendlyError,
  validateFirstServer, envChecklist, BACKEND_ENV } from "../../src/lib/readiness.ts";

const none = { desktopBridge:false, backendUrl:"", backendHealth:null, directoryReal:null,
  accountVerified:null, accountActive:null, connected:false, ipMoved:null };
test("readiness: nothing proven = 0%, benchmark never auto-passed", () => {
  const r = readiness(none); assert.equal(r.percent, 0); assert.equal(r.next, "app");
  const full = readiness({ desktopBridge:true, backendUrl:"https://b.example", backendHealth:true,
    directoryReal:true, accountVerified:true, accountActive:true, connected:true, ipMoved:true });
  assert.equal(full.percent, 100); assert.equal(full.steps.benchmark, "unknown");
  assert.match(full.verdict, /benchmark/);
  const noIp = readiness({ ...none, desktopBridge:true, connected:true, ipMoved:false });
  assert.notEqual(noIp.steps.connect, "done"); // connected without IP move != proven
  assert.equal(SETUP_STEPS.length, 7);
});
test("backend URL validation: https, no creds, http warning", () => {
  assert.equal(validateBackendUrl("https://b.example/").url, "https://b.example");
  assert.equal(validateBackendUrl("").ok, false);
  assert.equal(validateBackendUrl("ftp://x").ok, false);
  assert.equal(validateBackendUrl("https://user:pass@b.example").ok, false);
  assert.match(validateBackendUrl("http://b.example").warning, /unencrypted/);
  assert.equal(validateBackendUrl("http://localhost:8080").warning, undefined);
});
test("friendly errors: every failure has a next action", () => {
  for (const raw of ["account pending","access denied","plan expired","device limit reached",
    "no server provisioned","handshake timeout","locked out","bridge unavailable",
    "failed to fetch","kill switch gated","weird thing"]) {
    const f = friendlyError(raw); assert.ok(f.what.length > 3 && f.next.length > 10, raw);
  }
  assert.match(friendlyError("denied").next, /No workaround/);
});
test("first server validation: real host/key/location only", () => {
  const key = "A".repeat(43) + "=";
  assert.equal(validateFirstServer({ host:"203.0.113.5", port:51820, publicKey:key, city:"Miami", country:"US" }).ok, true);
  assert.equal(validateFirstServer({ host:"192.168.1.5", publicKey:key, city:"Miami", country:"US" }).ok, false);
  assert.equal(validateFirstServer({ host:"https://x.example", publicKey:key, city:"M", country:"US" }).ok, false);
  assert.equal(validateFirstServer({ host:"203.0.113.5", publicKey:"short", city:"M", country:"US" }).ok, false);
  assert.equal(validateFirstServer({ host:"203.0.113.5", publicKey:key, city:"", country:"" }).ok, false);
});
test("env checklist + deploy pack present, no real secrets", () => {
  assert.deepEqual(envChecklist(["ADMIN_TOKEN"]).missingRequired, ["DATA_FILE","ACCESS_PRIVATE_KEY_B64"]);
  assert.equal(envChecklist(BACKEND_ENV.map(e=>e.name)).ready, true);
  for (const f of ["server/deploy/.env.example","server/deploy/wicked-backend.service",
    "server/deploy/Caddyfile.example","server/deploy/backup.sh","server/deploy/healthcheck.sh",
    "docs/FULL_USE_GUIDE.md"]) assert.ok(existsSync(new URL("../../"+f, import.meta.url)), f);
  const env = readFileSync(new URL("../../server/deploy/.env.example", import.meta.url), "utf8");
  assert.match(env, /replace-with/); assert.ok(!/ADMIN_TOKEN=[0-9a-f]{32}/.test(env));
  const compose = readFileSync(new URL("../../server/deploy/docker-compose.yml", import.meta.url), "utf8");
  assert.ok(compose.includes("wicked-data:/data") && compose.includes("healthcheck"));
  const one = readFileSync(new URL("../../server/deploy/one-click.sh", import.meta.url), "utf8");
  assert.ok(one.includes("systemctl enable --now wicked-backend") && one.includes("umask 077"));
  const app = readFileSync(new URL("../../src/app/App.tsx", import.meta.url), "utf8");
  assert.ok(app.includes("<SetupPanel") && app.includes("0.8.10"));
});
