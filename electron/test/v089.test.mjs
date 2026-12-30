// v0.8.9: in-app auto-update like WickedKlipz. Check on open (toggle ON by
// default), banner, download/install click-only, Later dismissal, always
// straight to latest. No GitHub Release exists yet, so checks must honestly
// report "no update published" until the first release; proof needs an
// installed older version updating in-app (docs/RELEASING.md).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { createUpdater, UPDATE_FEED } = require("../updater.cjs");
const read = p => readFileSync(new URL("../../" + p, import.meta.url), "utf8");

function mockAutoUpdater(latest) {
  const handlers = {};
  return {
    autoDownload: true, autoInstallOnAppQuit: true, allowPrerelease: true, allowDowngrade: true,
    downloads: 0, installs: 0, latest,
    on(ev, cb) { handlers[ev] = cb; },
    emit(ev, arg) { handlers[ev]?.(arg); },
    async checkForUpdates() {
      if (this.latest) this.emit("update-available", { version: this.latest, releaseNotes: "notes" });
      else this.emit("update-not-available", { version: "0.8.9" });
      return { updateInfo: { version: this.latest || "0.8.9" }, isUpdateAvailable: !!this.latest };
    },
    async downloadUpdate() { this.downloads++; this.emit("update-downloaded", { version: this.latest }); },
    quitAndInstall() { this.installs++; },
  };
}
const make = (mock, extra = {}) => createUpdater({
  autoUpdaterImpl: mock, isPackaged: true, currentVersion: "0.8.9", autoCheck: true, ...extra,
});

test("version 0.8.10 + publish feed + unsigned relaxation documented", () => {
  const pkg = JSON.parse(read("package.json"));
  assert.equal(pkg.version, "0.8.10");
  assert.deepEqual(pkg.build.publish, { provider: "github", owner: "Tone730", repo: "WickedVpn" });
  assert.equal(pkg.build.win.verifyUpdateCodeSignature, false);
  assert.ok(pkg.dependencies["electron-updater"]);
  assert.deepEqual(UPDATE_FEED, { provider: "github", owner: "Tone730", repo: "WickedVpn" });
  assert.match(read("docs/RELEASING.md"), /No GitHub Release exists yet/);
});

test("click-only: available does not download; download does not install", async () => {
  const mock = mockAutoUpdater("0.9.0");
  const u = make(mock);
  assert.equal(mock.autoDownload, false);
  assert.equal(mock.autoInstallOnAppQuit, false);
  assert.equal(mock.allowPrerelease, false);
  assert.equal(mock.allowDowngrade, false);
  await u.check();
  assert.equal(u.status().state, "available");
  assert.equal(mock.downloads, 0);
  await u.download();
  assert.equal(u.status().state, "ready");
  assert.equal(mock.installs, 0);
});

test("install disconnects tunnel first, then quitAndInstall", async () => {
  const mock = mockAutoUpdater("0.9.0");
  let disconnected = false;
  const u = make(mock, { beforeInstall: async () => { disconnected = true; } });
  await u.check(); await u.download();
  assert.equal(await u.install(), true);
  await new Promise(r => setImmediate(r));
  assert.equal(disconnected, true);
  assert.equal(mock.installs, 1);
});

test("always latest: newer release supersedes downloaded intermediate", async () => {
  const mock = mockAutoUpdater("0.9.0");
  const u = make(mock);
  await u.check(); await u.download();
  assert.equal(u.status().state, "ready");
  mock.latest = "0.9.1";
  assert.equal(await u.install(), false); // intermediate never installed
  assert.equal(mock.installs, 0);
  assert.equal(u.status().version, "0.9.1");
});

test("no release yet is honest empty state, dev build says installed app", async () => {
  const mock = mockAutoUpdater(null);
  mock.checkForUpdates = async () => { throw new Error("Cannot find channel latest.yml 404"); };
  const u = make(mock);
  await u.check();
  assert.equal(u.status().state, "empty");
  const dev = createUpdater({ isPackaged: false, currentVersion: "0.8.9" });
  assert.equal(dev.status().state, "dev");
});

test("UI wiring: banner + Later + Settings toggle ON default, fake check gone", () => {
  const app = read("src/app/App.tsx");
  const panel = read("src/app/UpdatePanel.tsx");
  const enhance = read("src/app/EnhancePanel.tsx");
  const main = read("electron/main.cjs");
  const preload = read("electron/preload.cjs");
  assert.match(app, /updateCheck:true/);
  assert.match(app, /<UpdateBanner/);
  assert.match(app, /<UpdateSettingsRow/);
  assert.match(panel, /wicked\.updateLater/);
  assert.match(panel, /Later/);
  assert.match(panel, /Check for updates on open/);
  assert.doesNotMatch(enhance, /api\.github\.com\/repos\/Tone730\/WickedVpn\/releases/);
  assert.match(main, /createUpdater/);
  assert.match(main, /command: "disconnect"/);
  assert.match(preload, /onUpdateStatus/);
  const rel = read("ci/release.yml");
  assert.match(rel, /--publish always/);
  assert.match(rel, /latest\.yml/);
  assert.match(rel, /contents: write/);
});
