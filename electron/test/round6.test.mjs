import test from "node:test"; import assert from "node:assert/strict"; import {readFileSync} from "node:fs";
const read=f=>readFileSync(f,"utf8");
test("v0.8.7 site honest + premium glass",()=>{
 const s=read("site/index.html");
 assert.match(s,/One real Wicked server is live/); assert.match(s,/payments are NOT open/);
 assert.match(s,/backdrop-filter:blur/); assert.match(s,/prefers-reduced-motion/);
 assert.match(s,/pointer-events:none/); assert.match(s,/logo\.svg/);
 assert.doesNotMatch(s,/paid locations are NOT live/);
});
test("v0.8.7 admin + mobile glass, mobile key warning + clear",()=>{
 assert.match(read("site/admin.html"),/backdrop-filter:blur/);
 const m=read("site/mobile/index.html");
 assert.match(m,/Private key warning/); assert.match(m,/id="clear"/);
 assert.match(m,/cannot create a tunnel itself/); assert.match(m,/backdrop-filter:blur/);
});
test("v0.8.7 launch checklist honest blockers",()=>{
 const d=read("docs/LAUNCH_CHECKLIST.md");
 assert.match(d,/audited v0\.8\.10/); assert.match(d,/First real server LIVE/);
 assert.match(d,/update-server\.sh/); assert.match(d,/Keep Mullvad|keep Mullvad|Benchmark passes vs Mullvad/);
 assert.match(d,/Lawyer review/); assert.match(d,/Code-signing/);
});
test("v0.8.7 installer cleanup + version",()=>{
 const i=read("build/installer.nsh");
 assert.match(i,/ReadEnvStr \$1 PUBLIC/); assert.match(i,/\$1\\Desktop\\WickedVpn\.lnk/);
 assert.doesNotMatch(i,/\$PUBLIC\\/); // not an NSIS variable; makensis rejects it
 assert.match(i,/Never deletes user configs/);
 assert.equal(JSON.parse(read("package.json")).version,"0.8.10");
 assert.match(read("server/backend/core.mjs"),/version: "0\.8\.10"/);
 assert.match(read("src/app/App.tsx"),/v0\.8\.10/);
});
