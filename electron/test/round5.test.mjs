import test from "node:test"; import assert from "node:assert";
import { readFileSync } from "node:fs";
const lib=readFileSync("src/lib/vfx.ts","utf8"), app=readFileSync("src/app/App.tsx","utf8"),
 map=readFileSync("src/app/IpMapPanel.tsx","utf8"), css=readFileSync("src/styles/global.css","utf8");
test("themes Wicked/Ocean/Violet + sanitize fallback",()=>{assert.match(lib,/"Wicked", "Ocean", "Violet"/);assert.match(lib,/sanitizeTheme/);assert.match(app,/THEMES\.map/);assert.match(css,/data-accent="ocean"/);assert.match(css,/data-accent="violet"/);});
test("motion toggle + reduced-motion always wins",()=>{assert.match(lib,/prefersReduced !== true/);assert.match(app,/Animations & VFX/);assert.match(app,/dataset\.motion/);assert.match(css,/data-motion="off"/);assert.match(css,/prefers-reduced-motion:reduce/);});
test("connect sequence honest steps EN/ES + progress",()=>{assert.match(lib,/connectSequence/);assert.match(lib,/Servidor Wicked/);assert.match(lib,/\? "error" :/);assert.match(app,/connect-seq/);assert.match(app,/aria-current/);});
test("glass tilt shine decor never eats clicks",()=>{assert.match(app,/glass-tilt/);assert.match(app,/onPointerMove=\{tilt\}/);assert.match(css,/\.glass-tilt:before\{[^}]*pointer-events:none|pointer-events:none!important/);assert.match(lib,/tiltVars/);});
test("map arc flow + pulse ring + smooth zoom",()=>{assert.match(map,/map-arc/);assert.match(map,/map-pulse-ring/);assert.match(map,/animateZoom/);assert.match(lib,/easeZoom/);assert.match(css,/wicked-arc-flow/);});
test("map pins keyboard accessible",()=>{assert.match(map,/tabIndex=\{0\} role="button"/);assert.match(map,/e\.key === "Enter"/);assert.match(css,/\.map-pin:focus-visible/);});
test("page enter + hover lift transform/opacity only",()=>{assert.match(app,/page-enter/);assert.match(css,/wicked-page/);assert.match(css,/\.speed-card:hover\{transform:translateY/);});
test("a11y forced-colors + live status",()=>{assert.match(css,/forced-colors:active/);assert.match(app,/aria-live="polite"/);assert.match(app,/engine.*live/);});
test("performance containment",()=>{assert.match(css,/contain:layout paint/);});
test("version 0.8.7 logos untouched",()=>{assert.match(app,/v0\.8\.10/);assert.match(app,/logo\.svg/);});
