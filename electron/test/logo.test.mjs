import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
const read = p => fs.readFileSync(new URL("../../"+p, import.meta.url), "utf8");
test("logo/icon everywhere", () => {
  const ico = Buffer.from(read("build/icon.ico.b64"), "base64");
  assert.deepEqual([...ico.subarray(0,4)], [0,0,1,0]); // ICO magic
  assert.ok(ico.readUInt16LE(4) >= 7); // 16..256 sizes
  const png = Buffer.from(read("build/icon.png.b64"), "base64");
  assert.equal(png.subarray(1,4).toString(), "PNG");
  for (const p of ["public/logo.svg","public/favicon.svg","site/logo.svg","site/favicon.svg","site/mobile/icon.svg"])
    assert.match(read(p), /data:image\/jpeg;base64,/);
  assert.match(read("src/app/App.tsx"), /logo\.svg/);
  assert.match(read("electron/main.cjs"), /icon: appIconPath\(\)/);
  assert.match(read("site/index.html"), /logo\.svg/);
  assert.match(read("site/admin.html"), /logo\.svg/);
  assert.match(read("site/mobile/manifest.webmanifest"), /icon\.svg/);
  const pkg = JSON.parse(read("package.json"));
  assert.equal(pkg.version, "0.8.10");
  assert.equal(pkg.build.win.icon, "build/icon.ico");
  assert.equal(pkg.build.nsis.installerIcon, "build/icon.ico");
});
