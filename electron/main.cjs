const { app, BrowserWindow, ipcMain, Tray, Menu, Notification, nativeImage, shell } = require("electron");
const net = require("node:net");
const fs = require("node:fs");
// v0.6.2: NEVER silent-close. An import/connect exception must surface as a
// visible error, not kill the app (John: "app closed itself after import").
function crashLog(kind, err) {
  try {
    const dir = app.getPath("userData");
    fs.mkdirSync(dir, { recursive: true });
    fs.appendFileSync(path.join(dir, "crash.log"),
      `${new Date().toISOString()} ${kind}: ${String(err && err.stack || err).slice(0, 2000)}\n`);
  } catch {}
}
process.on("uncaughtException", err => { crashLog("uncaughtException", err); });
process.on("unhandledRejection", err => { crashLog("unhandledRejection", err); });
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { MAX_FRAME, encodeFrame, decodeFrame } = require("./service-protocol.cjs");
const warpCore = require("./warp-core.cjs");
const { createUpdater } = require("./updater.cjs");

const PIPE_PATH = "\\\\.\\pipe\\WickedVpn.Control.v1";
const isDev = !app.isPackaged;
const DEV_ORIGIN = "http://127.0.0.1:5173";
const APP_FILE_URL = pathToFileURL(path.join(__dirname, "../dist/index.html")).href;

function assertTrustedFrame(event) {
  const frame = event.senderFrame;
  if (!frame || frame !== event.sender.mainFrame) throw new Error("UNTRUSTED_IPC_FRAME");
  const url = frame.url;
  if (isDev ? url !== DEV_ORIGIN + "/" && !url.startsWith(DEV_ORIGIN + "/") : url !== APP_FILE_URL) {
    throw new Error("UNTRUSTED_IPC_ORIGIN");
  }
}

function requestService(message, timeoutMs = 5000) {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection(PIPE_PATH);
    let buffer = Buffer.alloc(0);
    let expectedTotal = null;
    let settled = false;
    const finish = (error, value) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      error ? reject(error) : resolve(value);
    };
    socket.setTimeout(timeoutMs, () => finish(new Error("SERVICE_TIMEOUT")));
    socket.on("error", () => finish(new Error("SERVICE_UNAVAILABLE")));
    socket.on("connect", () => {
      try {
        socket.write(encodeFrame(message));
      } catch {
        finish(new Error("REQUEST_TOO_LARGE"));
      }
    });
    socket.on("data", chunk => {
      if (settled) return;
      if (buffer.length + chunk.length > MAX_FRAME + 4) {
        finish(new Error("INVALID_SERVICE_FRAME"));
        return;
      }
      buffer = Buffer.concat([buffer, chunk], buffer.length + chunk.length);
      if (expectedTotal === null && buffer.length >= 4) {
        const length = buffer.readInt32LE(0);
        if (length <= 0 || length > MAX_FRAME) {
          finish(new Error("INVALID_SERVICE_FRAME"));
          return;
        }
        expectedTotal = length + 4;
      }
      if (expectedTotal !== null && buffer.length >= expectedTotal) {
        if (buffer.length !== expectedTotal) {
          finish(new Error("INVALID_SERVICE_FRAME"));
          return;
        }
        try {
          finish(null, decodeFrame(buffer));
        } catch (error) {
          finish(error);
        }
      }
    });
    socket.on("end", () => {
      if (!settled) finish(new Error("INCOMPLETE_SERVICE_RESPONSE"));
    });
    socket.on("close", () => {
      if (!settled) finish(new Error("INCOMPLETE_SERVICE_RESPONSE"));
    });
  });
}

function validProfileId(value) {
  return typeof value === "string" && /^[a-zA-Z0-9._-]{1,80}$/.test(value);
}

ipcMain.handle("wicked:status", async event => {
  assertTrustedFrame(event);
  return requestService({ command: "status" });
});
ipcMain.handle("wicked:connect", async (event, profileId) => {
  assertTrustedFrame(event);
  if (!validProfileId(profileId)) throw new Error("INVALID_PROFILE_ID");
  return requestService({
    command: "connect",
    profileId,
    accessKeyReference: "vault:VpnHoodAccessKey"
  }, 45000); // service request budget is 30s; outlast it so its real error wins
});
ipcMain.handle("wicked:connect-wireguard", async (event, config, enableKillSwitch) => {
  assertTrustedFrame(event);
  if (typeof config !== "string" || config.length === 0 || config.length > 8192)
    return { success: false, command: "connect-wireguard", errorCode: "INVALID_REQUEST" };
  try {
    return await requestService({ command: "connect-wireguard", profileId: "own-tunnel", wireGuardConfig: config, enableKillSwitch: enableKillSwitch === true }, 180000);
  } catch (e) {
    return { success: false, command: "connect-wireguard",
      errorCode: String(e && e.message || "SERVICE_UNAVAILABLE"),
      detail: "Wicked service did not answer — nothing is connected. Reopen the app and retry." };
  }
});
// v0.8 one-tap keyless Cloudflare WARP: generate a personal WireGuard profile
// (no account, no card — the device self-registers) and connect it through the
// proven connect-wireguard path. Personal own-use only, never a Wicked location.
function warpWgKeypair() {
  const crypto = require("node:crypto");
  const { publicKey, privateKey } = crypto.generateKeyPairSync("x25519");
  return {
    publicKeyB64: warpCore.rawKeyB64(publicKey.export({ type: "spki", format: "der" })),
    privateKeyB64: warpCore.rawKeyB64(privateKey.export({ type: "pkcs8", format: "der" })),
  };
}
function httpsPostJson(url, headers, body, timeoutMs) {
  return new Promise((resolve, reject) => {
    const https = require("node:https");
    let settled = false;
    const done = (err, val) => { if (settled) return; settled = true; err ? reject(err) : resolve(val); };
    let req;
    try {
      // Cloudflare's WARP API requires TLS 1.2 and rejects TLS 1.3 (Node's
      // default), so pin the version. HTTP/1.1 is Node's default here.
      req = https.request(url, { method: "POST", headers, minVersion: "TLSv1.2", maxVersion: "TLSv1.2" }, res => {
        if (res.statusCode < 200 || res.statusCode >= 300) { res.resume(); done(new Error("WARP_HTTP_" + res.statusCode)); return; }
        let data = ""; let len = 0;
        res.setEncoding("utf8");
        res.on("data", c => { len += c.length; if (len > 262144) { res.destroy(); done(new Error("WARP_RESP_TOO_BIG")); return; } data += c; });
        res.on("end", () => { try { done(null, JSON.parse(data)); } catch { done(new Error("WARP_BAD_JSON")); } });
      });
    } catch { done(new Error("WARP_REQUEST_FAILED")); return; }
    req.setTimeout(timeoutMs, () => { req.destroy(); done(new Error("WARP_TIMEOUT")); });
    req.on("error", () => done(new Error("WARP_UNREACHABLE")));
    req.end(body);
  });
}
ipcMain.handle("wicked:warp-wg-connect", async (event, killSwitch) => {
  assertTrustedFrame(event);
  try {
    const { publicKeyB64, privateKeyB64 } = warpWgKeypair();
    const reg = await httpsPostJson(warpCore.REG_URL, warpCore.warpRegHeaders(),
      warpCore.warpRegBody(publicKeyB64, new Date().toISOString()), 15000);
    const p = warpCore.parseWarpReg(reg);
    const config = warpCore.assembleWarpConfig({ privateKeyB64, v4: p.v4, v6: p.v6, peerPublicKey: p.peerPublicKey, endpoint: p.endpoint });
    return await requestService({ command: "connect-wireguard", profileId: "own-tunnel", wireGuardConfig: config, enableKillSwitch: killSwitch === true }, 180000);
  } catch (e) {
    return { success: false, command: "warp-wg-connect",
      errorCode: String(e && e.message || "WARP_SETUP_FAILED"),
      detail: "Couldn't set up a keyless WARP tunnel just now — nothing is connected. Try again, or use the official WARP app." };
  }
});
ipcMain.handle("wicked:home-start", async (event, serverConf) => {
  assertTrustedFrame(event);
  if (typeof serverConf !== "string" || serverConf.length === 0 || serverConf.length > 8192)
    return { success: false, command: "home-start", errorCode: "INVALID_REQUEST" };
  return requestService({ command: "home-start", profileId: "home-server", wireGuardConfig: serverConf }, 45000);
});
ipcMain.handle("wicked:home-stop", async event => {
  assertTrustedFrame(event);
  return requestService({ command: "home-stop" }, 45000);
});
for (const [channel, command, timeout] of [
  ["wicked:warp-status", "warp-status", 10000],
  ["wicked:tor-start", "tor-start", 15000],
  ["wicked:tor-stop", "tor-stop", 15000],
  ["wicked:tor-status", "tor-status", 10000],
  ["wicked:warp-connect", "warp-connect", 30000],
  ["wicked:warp-disconnect", "warp-disconnect", 30000],
  ["wicked:apps-detect", "apps-detect", 10000],
  ["wicked:engines-status", "engines-status", 10000],
  ["wicked:kill-switch-status", "kill-switch-status", 10000],
  ["wicked:kill-switch-remove", "kill-switch-remove", 30000],
]) {
  ipcMain.handle(channel, async event => {
    assertTrustedFrame(event);
    return requestService({ command }, timeout);
  });
}
ipcMain.handle("wicked:tor-start-bridges", async (event, bridges) => {
  assertTrustedFrame(event);
  if (typeof bridges !== "string" || bridges.length === 0 || bridges.length > 8192)
    return { success: false, command: "tor-start-bridges", errorCode: "INVALID_REQUEST" };
  return requestService({ command: "tor-start-bridges", layerConfig: bridges }, 15000);
});
for (const [channel, command, timeout] of [
  ["wicked:openvpn-start", "openvpn-start", 30000],
  ["wicked:amnezia-start", "amnezia-start", 60000],
  ["wicked:native-connect", "native-connect", 90000],
  ["wicked:native-status", "native-status", 30000],
  ["wicked:native-disconnect", "native-disconnect", 60000],
]) {
  ipcMain.handle(channel, async (event, layerConfig) => {
    assertTrustedFrame(event);
    if (typeof layerConfig !== "string" || layerConfig.length === 0 || layerConfig.length > 13000)
      return { success: false, command, errorCode: "INVALID_REQUEST" };
    return requestService({ command, layerConfig }, timeout);
  });
}
ipcMain.handle("wicked:proxy-start", async (event, kind, uri) => {
  assertTrustedFrame(event);
  if (!["shadowsocks", "xray", "hysteria", "wstunnel", "chisel", "dnscrypt"].includes(kind) ||
      typeof uri !== "string" || uri.length === 0 || uri.length > 4096)
    return { success: false, command: "proxy-start", errorCode: "INVALID_REQUEST" };
  return requestService({ command: "proxy-start", layerConfig: JSON.stringify({ kind, uri }) }, 30000);
});
for (const [channel, command] of [
  ["wicked:proxy-status", "proxy-status"],
  ["wicked:proxy-stop", "proxy-stop"],
]) {
  ipcMain.handle(channel, async (event, kind) => {
    assertTrustedFrame(event);
    if (!["shadowsocks", "xray", "hysteria", "wstunnel", "chisel", "dnscrypt"].includes(kind))
      return { success: false, command, errorCode: "INVALID_REQUEST" };
    return requestService({ command, layerConfig: kind }, 15000);
  });
}
for (const [channel, command, timeout] of [
  ["wicked:openvpn-status", "openvpn-status", 10000],
  ["wicked:openvpn-stop", "openvpn-stop", 15000],
  ["wicked:amnezia-status", "amnezia-status", 15000],
  ["wicked:amnezia-stop", "amnezia-stop", 60000],
]) {
  ipcMain.handle(channel, async event => {
    assertTrustedFrame(event);
    return requestService({ command }, timeout);
  });
}
// v0.5.6 VpnHood finished: provision own-server access key into DPAPI
// vault (never stored/shown by UI), connect with explicit consent.
ipcMain.handle("wicked:vpnhood-provision", async (event, key) => {
  assertTrustedFrame(event);
  if (typeof key !== "string" || key.length < 40 || key.length > 4096 || /\s/.test(key))
    return { success: false, command: "vpnhood-provision", errorCode: "VPNHOOD_KEY_INVALID" };
  return requestService({ command: "vpnhood-provision", layerConfig: key.trim() }, 30000);
});
ipcMain.handle("wicked:vpnhood-connect", async (event, consent) => {
  assertTrustedFrame(event);
  if (consent !== true)
    return { success: false, command: "connect", errorCode: "CONSENT_REQUIRED" };
  return requestService({ command: "connect", profileId: "vpnhood-own",
    accessKeyReference: "vault:VpnHoodAccessKey", consentNoKillSwitch: true }, 60000);
});
ipcMain.handle("wicked:vpnhood-status", async event => {
  assertTrustedFrame(event);
  return requestService({ command: "vpnhood-status" }, 10000);
});
// v0.5.7 system-wide proxy + split-tunnel staging (OFF/consent gated).
ipcMain.handle("wicked:system-proxy", async (event, action, port, kind) => {
  assertTrustedFrame(event);
  if (!["on", "off", "status"].includes(action) ||
      (action === "on" && (![1080, 10808, 10809, 10812, 10813].includes(port) || !["socks5", "http"].includes(kind))))
    return { success: false, command: "system-proxy", errorCode: "INVALID_REQUEST" };
  return requestService({ command: "system-proxy",
    layerConfig: JSON.stringify({ action, port: port ?? 0, kind: kind ?? "" }) }, 15000);
});
ipcMain.handle("wicked:split-apply", async (event, json) => {
  assertTrustedFrame(event);
  if (typeof json !== "string" || json.length === 0 || json.length > 8000)
    return { success: false, command: "split-apply", errorCode: "INVALID_REQUEST" };
  return requestService({ command: "split-apply", layerConfig: json }, 15000);
});
// v0.5.9 SIMPLE CONNECT: saved-tunnel auto path + one-click home setup.
// Home setup runs the BUNDLED script elevated via a normal Windows UAC
// admin prompt (Start-Process -Verb RunAs) — never silent elevation,
// consent flag required, fixed script names only, no caller paths/args.
ipcMain.handle("wicked:home-setup", async (event, kind, consent) => {
  assertTrustedFrame(event);
  if (consent !== true)
    return { success: false, command: "home-setup", errorCode: "CONSENT_REQUIRED" };
  const scriptName = kind === "wireguard" ? "Setup-WickedHomeServer.ps1"
    : kind === "vpnhood" ? "Setup-VpnHoodServer.ps1" : null;
  if (!scriptName)
    return { success: false, command: "home-setup", errorCode: "INVALID_REQUEST" };
  const fs = require("node:fs");
  const { spawn } = require("node:child_process");
  const candidates = [
    path.join(process.resourcesPath || "", "scripts-home", scriptName),
    path.join(__dirname, "../server", kind === "wireguard" ? "home-windows" : "vpnhood", scriptName),
  ];
  const script = candidates.find(p => { try { return fs.existsSync(p); } catch { return false; } });
  if (!script)
    return { success: false, command: "home-setup", errorCode: "SETUP_SCRIPT_NOT_BUNDLED" };
  const ps = `try { $p = Start-Process powershell -Verb RunAs -Wait -PassThru ` +
    `-ArgumentList '-ExecutionPolicy','Bypass','-File','\"${script.replace(/'/g, "''")}\"'; exit $p.ExitCode } ` +
    `catch { exit 1223 }`; // 1223 = user cancelled the UAC prompt
  return new Promise(resolve => {
    const child = spawn("powershell.exe",
      ["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", ps],
      { windowsHide: true });
    const timer = setTimeout(() => { try { require("node:child_process").spawn("taskkill.exe", ["/PID", String(child.pid), "/T", "/F"]); } catch { child.kill(); } resolve(
      { success: false, command: "home-setup", errorCode: "SETUP_TIMEOUT" }); }, 600000);
    child.on("error", () => { clearTimeout(timer); resolve(
      { success: false, command: "home-setup", errorCode: "SETUP_LAUNCH_FAILED" }); });
    child.on("close", code => { clearTimeout(timer); resolve(code === 0
      ? { success: true, command: "home-setup", detail: kind }
      : { success: false, command: "home-setup",
          errorCode: code === 1223 ? "ADMIN_CANCELLED" : "SETUP_FAILED" }); });
  });
});
for (const [channel, command, timeout] of [
  ["wicked:simple-status", "simple-status", 10000],
  ["wicked:simple-disconnect", "simple-disconnect", 120000], // tunnel uninstall can take 30s+; UI must outlast it
  ["wicked:simple-forget", "simple-forget", 10000],
  ["wicked:home-peer-connect", "home-peer-connect", 180000],
  ["wicked:vpnhood-provision-file", "vpnhood-provision-file", 30000],
]) {
  ipcMain.handle(channel, async event => {
    assertTrustedFrame(event);
    return requestService({ command }, timeout);
  });
}
ipcMain.handle("wicked:simple-save", async (event, kind, config) => {
  assertTrustedFrame(event);
  if (typeof kind !== "string" || kind.length > 40 ||
      typeof config !== "string" || Buffer.byteLength(JSON.stringify({kind,config}),"utf8") > 60000)
    return { success: false, command: "simple-save", errorCode: "INVALID_REQUEST" };
  return requestService({ command: "simple-save",
    layerConfig: JSON.stringify({ kind, config }) }, 15000);
});
ipcMain.handle("wicked:provision-connect", async (event, accountNumber, backendUrl, killSwitch, options) => {
  assertTrustedFrame(event);
  const acct = typeof accountNumber === "string" ? accountNumber.replace(/\D/g, "") : "";
  if (acct && acct.length !== 16)
    return { success: false, command: "provision-connect", errorCode: "ACCOUNT_INVALID",
      detail: "Account number must be 16 digits." };
  const url = typeof backendUrl === "string" && backendUrl.length <= 200 ? backendUrl : "";
  if (url && !url.startsWith("https://"))
    return { success: false, command: "provision-connect", errorCode: "BACKEND_NOT_HTTPS",
      detail: "Backend must be HTTPS." };
  try {
    return await requestService({ command: "provision-connect",
      layerConfig: JSON.stringify({ accountNumber: acct, backendUrl: url, killSwitch: killSwitch === true,
        tcpFallback: options?.tcpFallback === true, adBlockDns: options?.adBlockDns === true,
        allowLan: options?.allowLan === true, compatMtu: options?.compatMtu === true }) }, 250000);
  } catch (e) {
    return { success: false, command: "provision-connect",
      errorCode: String(e && e.message || "SERVICE_UNAVAILABLE"),
      detail: "Wicked service did not answer — nothing is connected. Reopen the app and retry." };
  }
});
ipcMain.handle("wicked:account-status", async event => {
  assertTrustedFrame(event);
  return requestService({ command: "account-status" }, 10000);
});
ipcMain.handle("wicked:simple-connect", async (event, consent, killSwitch) => {
  assertTrustedFrame(event);
  return requestService({ command: "simple-connect",
    consentNoKillSwitch: consent === true,
    layerConfig: JSON.stringify({ killSwitch: killSwitch === true }) }, 180000);
});
ipcMain.handle("wicked:disconnect", async event => {
  assertTrustedFrame(event);
  return requestService({ command: "disconnect" }, 120000);
});
// Real TCP-connect latency probe to a user-specified server. Rate-limited,
// validated, no payload sent. Sample locations have no host and cannot probe.
let lastProbeAt = 0;
ipcMain.handle("wicked:probe", async (event, host, port) => {
  assertTrustedFrame(event);
  if (typeof host !== "string" || !/^[a-zA-Z0-9.-]{1,253}$/.test(host) || host.includes(".."))
    return { ok: false, error: "INVALID_HOST" };
  if (!Number.isInteger(port) || port < 1 || port > 65535) return { ok: false, error: "INVALID_PORT" };
  const now = Date.now();
  if (now - lastProbeAt < 1000) return { ok: false, error: "RATE_LIMITED" };
  lastProbeAt = now;
  const started = Date.now();
  return new Promise(resolve => {
    const socket = net.createConnection({ host, port });
    const done = result => { socket.destroy(); resolve(result); };
    socket.setTimeout(5000, () => done({ ok: false, error: "TIMEOUT" }));
    socket.on("connect", () => done({ ok: true, ms: Date.now() - started }));
    socket.on("error", () => done({ ok: false, error: "UNREACHABLE" }));
  });
});


// Tray + notifications: OFF by default, created only when the renderer
// reports the user turned the toggle on. Every step is guarded — a missing
// icon or unsupported platform returns an honest error, never a crash.
function appIconPath() {
  const fs = require("node:fs");
  for (const candidate of [
    path.join(process.resourcesPath || "", "icon.png"),
    path.join(__dirname, "../build/icon.png"),
    path.join(__dirname, "../build/icon.ico"),
  ]) {
    try { if (candidate && fs.existsSync(candidate)) return candidate; } catch { /* next */ }
  }
  return undefined;
}
let tray = null;
let notificationsEnabled = false;
function trayIcon() {
  const fs = require("node:fs");
  for (const candidate of [
    appIconPath(),
    path.join(__dirname, "../build/icon.ico"),
  ]) {
    if (!candidate) continue;
    try {
      if (fs.existsSync(candidate)) {
        const img = nativeImage.createFromPath(candidate);
        if (!img.isEmpty()) return img;
      }
    } catch { /* try next */ }
  }
  return null;
}
ipcMain.handle("wicked:set-tray", async (event, enabled) => {
  assertTrustedFrame(event);
  if (typeof enabled !== "boolean") return { ok: false, error: "INVALID_VALUE" };
  try {
    if (!enabled) { tray?.destroy(); tray = null; return { ok: true }; }
    if (tray) return { ok: true };
    const icon = trayIcon();
    if (!icon) return { ok: false, error: "TRAY_ICON_UNAVAILABLE" };
    tray = new Tray(icon);
    tray.setToolTip("WICKED VPN");
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: "Show WICKED VPN", click: () => showMainWindow() },
      { type: "separator" },
      { label: "Quit", click: () => { app.isQuitting = true; app.quit(); } },
    ]));
    tray.on("click", () => {
      if (!mainWindow || mainWindow.isDestroyed()) { showMainWindow(); return; }
      mainWindow.isVisible() ? mainWindow.hide() : showMainWindow();
    });
    return { ok: true };
  } catch { tray = null; return { ok: false, error: "TRAY_UNAVAILABLE" }; }
});
ipcMain.handle("wicked:set-launch-on-startup", async (event, enabled, startMinimized) => {
  assertTrustedFrame(event);
  if (typeof enabled !== "boolean") return { ok: false, error: "INVALID_VALUE" };
  try {
    // v0.8.7 Start with Windows: OFF by default, only from the explicit
    // toggle. Explicit packaged exe path (never a dev electron binary);
    // --hidden only when Start minimized is also ON. Turning OFF clears
    // the login item so uninstall/upgrade never leaves a stale entry.
    const args = enabled && startMinimized === true ? ["--hidden"] : [];
    app.setLoginItemSettings({ openAtLogin: enabled, openAsHidden: false,
      path: process.execPath, args });
    return { ok: true, openAtLogin: app.getLoginItemSettings({ path: process.execPath, args }).openAtLogin };
  } catch { return { ok: false, error: "LOGIN_ITEM_FAILED" }; }
});
ipcMain.handle("wicked:set-notifications", async (event, enabled) => {
  assertTrustedFrame(event);
  if (typeof enabled !== "boolean") return { ok: false, error: "INVALID_VALUE" };
  notificationsEnabled = enabled;
  if (enabled && !Notification.isSupported())
    return { ok: false, error: "NOTIFICATIONS_UNSUPPORTED" };
  return { ok: true };
});
ipcMain.handle("wicked:notify", async (event, title, body) => {
  assertTrustedFrame(event);
  if (!notificationsEnabled) return { ok: false, error: "NOTIFICATIONS_OFF" };
  if (typeof title !== "string" || typeof body !== "string" ||
      title.length > 80 || body.length > 240)
    return { ok: false, error: "INVALID_VALUE" };
  try {
    if (!Notification.isSupported()) return { ok: false, error: "NOTIFICATIONS_UNSUPPORTED" };
    new Notification({ title, body, icon: appIconPath() }).show();
    return { ok: true };
  } catch { return { ok: false, error: "NOTIFICATION_FAILED" }; }
});

function showMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) createWindow();
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show(); mainWindow.focus();
}
function createWindow() {
  const win = new BrowserWindow({
    width: 1440,
    height: 940,
    minWidth: 1080,
    minHeight: 720,
    backgroundColor: "#080b0a",
    title: "WICKED VPN",
    icon: appIconPath(),
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    // Official links open in the real browser (https only); app window
    // itself never navigates away.
    if (/^https:\/\//i.test(url)) shell.openExternal(url).catch(() => {});
    return { action: "deny" };
  });
  win.webContents.on("render-process-gone", (_e, details) => {
    crashLog("render-process-gone", details && details.reason);
    if (!win.isDestroyed()) win.reload(); // visible recovery, never silent close
  });
  win.on("unresponsive", () => crashLog("unresponsive", "window unresponsive"));
  win.webContents.on("will-navigate", (event, url) => {
    const trusted = isDev
      ? url === DEV_ORIGIN || url.startsWith(DEV_ORIGIN + "/")
      : url === APP_FILE_URL;
    if (!trusted) event.preventDefault();
  });

  mainWindow = win;
  // v0.8.7: launched by Windows with Start minimized ON (--hidden):
  // open minimized to the taskbar, never invisible with no way back.
  if (process.argv.includes("--hidden")) win.minimize();
  win.on("close", (event) => {
    // Tray ON (opt-in): close hides to tray instead of quitting, so the
    // tunnel UI is always one click away. Tray OFF: normal quit.
    if (tray && !app.isQuitting) { event.preventDefault(); win.hide(); }
  });
  win.on("closed", () => { if (mainWindow === win) mainWindow = null; });
  if (isDev) win.loadURL(DEV_ORIGIN);
  else win.loadFile(path.join(__dirname, "../dist/index.html"));
}

let mainWindow = null;
const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
  app.whenReady().then(() => {
  createWindow();
  app.on("activate", () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
  });
}
app.on("child-process-gone", (_e, details) => crashLog("child-process-gone", details && details.reason));

// v0.8.9 auto-update (like WickedKlipz): check the GitHub Release feed on
// open, banner when newer exists, download/install ONLY on click. The
// renderer syncs the Settings toggle (ON by default) before the first
// delayed check fires. Install disconnects the tunnel first.
const updater = createUpdater({
  autoCheck: true,
  beforeInstall: async () => { try { await requestService({ command: "disconnect" }, 6000); } catch {} },
  onStatus: status => {
    if (mainWindow && !mainWindow.isDestroyed())
      mainWindow.webContents.send("wicked:update-status-push", status);
  },
});
updater.start();
for (const [channel, fn] of [
  ["wicked:update-status", () => updater.status()],
  ["wicked:update-check", () => updater.check()],
  ["wicked:update-download", () => updater.download()],
  ["wicked:update-install", async () => ({ ok: await updater.install() })],
]) ipcMain.handle(channel, async event => { assertTrustedFrame(event); return fn(); });
ipcMain.handle("wicked:update-set-auto-check", async (event, enabled) => {
  assertTrustedFrame(event);
  if (typeof enabled !== "boolean") return { ok: false, error: "INVALID_VALUE" };
  return { ok: true, autoCheck: updater.setAutoCheck(enabled) };
});
app.on("window-all-closed", () => { if (process.platform !== "darwin" && !tray) app.quit(); });
