// build/icon.ico ships base64-encoded (text-only repo pushes); decode before packaging.
const fs = require("node:fs");
const path = require("node:path");
const src = path.join(__dirname, "..", "build", "icon.ico.b64");
const dst = path.join(__dirname, "..", "build", "icon.ico");
fs.writeFileSync(dst, Buffer.from(fs.readFileSync(src, "utf8"), "base64"));
console.log("Wrote", dst);
