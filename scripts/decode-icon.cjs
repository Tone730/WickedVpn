// App icons ship base64-encoded (text-only repo pushes); decode before packaging.
// build/icon.ico = EXE/installer icon (16-256px), build/icon.png = window/tray.
const fs = require("node:fs");
const path = require("node:path");
for (const name of ["icon.ico", "icon.png"]) {
  const src = path.join(__dirname, "..", "build", name + ".b64");
  const dst = path.join(__dirname, "..", "build", name);
  const data = Buffer.from(fs.readFileSync(src, "utf8"), "base64");
  if (data.length < 100) throw new Error("Decoded " + name + " looks empty");
  fs.writeFileSync(dst, data);
  console.log("Wrote", dst, data.length, "bytes");
}
