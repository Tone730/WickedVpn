const { app, BrowserWindow, ipcMain } = require("electron");
const net = require("node:net");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const PIPE_PATH = "\\\\.\\pipe\\WickedVpn.Control.v1";
const MAX_FRAME = 16 * 1024;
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
    let expected = null;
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
      const payload = Buffer.from(JSON.stringify(message), "utf8");
      if (payload.length > MAX_FRAME) return finish(new Error("REQUEST_TOO_LARGE"));
      const header = Buffer.alloc(4);
      header.writeInt32LE(payload.length, 0);
      socket.write(Buffer.concat([header, payload]));
    });
    socket.on("data", chunk => {
      buffer = Buffer.concat([buffer, chunk]);
      if (expected === null && buffer.length >= 4) {
        expected = buffer.readInt32LE(0);
        buffer = buffer.subarray(4);
        if (expected <= 0 || expected > MAX_FRAME) return finish(new Error("INVALID_SERVICE_FRAME"));
      }
      if (expected !== null && buffer.length >= expected) {
        try { finish(null, JSON.parse(buffer.subarray(0, expected).toString("utf8"))); }
        catch { finish(new Error("INVALID_SERVICE_RESPONSE")); }
      }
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
  }, 30000);
});
ipcMain.handle("wicked:disconnect", async event => {
  assertTrustedFrame(event);
  return requestService({ command: "disconnect" }, 15000);
});

function createWindow() {
  const win = new BrowserWindow({
    width: 1440,
    height: 940,
    minWidth: 1080,
    minHeight: 720,
    backgroundColor: "#080b0a",
    title: "WICKED VPN",
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (event, url) => {
    const trusted = isDev
      ? url === DEV_ORIGIN || url.startsWith(DEV_ORIGIN + "/")
      : url === APP_FILE_URL;
    if (!trusted) event.preventDefault();
  });

  if (isDev) win.loadURL(DEV_ORIGIN);
  else win.loadFile(path.join(__dirname, "../dist/index.html"));
}

app.whenReady().then(() => {
  createWindow();
  app.on("activate", () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
