const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("wickedDesktop", Object.freeze({
  status: () => ipcRenderer.invoke("wicked:status"),
  connect: (profileId) => ipcRenderer.invoke("wicked:connect", profileId),
  disconnect: () => ipcRenderer.invoke("wicked:disconnect"),
  probe: (host, port) => ipcRenderer.invoke("wicked:probe", host, port),
  // Tray/notifications are opt-in toggles (OFF by default in the UI); the
  // main process re-checks the enabled flag before showing anything.
  setTray: (enabled) => ipcRenderer.invoke("wicked:set-tray", enabled === true),
  setLaunchOnStartup: (enabled, startMinimized) => ipcRenderer.invoke("wicked:set-launch-on-startup", enabled === true, startMinimized === true),
  setNotifications: (enabled) => ipcRenderer.invoke("wicked:set-notifications", enabled === true),
  notify: (title, body) => ipcRenderer.invoke("wicked:notify", String(title ?? ""), String(body ?? "")),
  // One-click home server: config text (contains private key) goes only to
  // the local service over the ACL'd pipe; service validates + gates it.
  connectWireGuard: (config, enableKillSwitch) => ipcRenderer.invoke("wicked:connect-wireguard", String(config ?? ""), enableKillSwitch === true),
  killSwitchStatus: () => ipcRenderer.invoke("wicked:kill-switch-status"),
  killSwitchRemove: () => ipcRenderer.invoke("wicked:kill-switch-remove"),
  homeStart: (serverConf) => ipcRenderer.invoke("wicked:home-start", String(serverConf ?? "")),
  homeStop: () => ipcRenderer.invoke("wicked:home-stop"),
  warpStatus: () => ipcRenderer.invoke("wicked:warp-status"),
  torStart: () => ipcRenderer.invoke("wicked:tor-start"),
  torStop: () => ipcRenderer.invoke("wicked:tor-stop"),
  torStatus: () => ipcRenderer.invoke("wicked:tor-status"),
  warpConnect: () => ipcRenderer.invoke("wicked:warp-connect"),
  warpDisconnect: () => ipcRenderer.invoke("wicked:warp-disconnect"),
  // v0.8 one-tap keyless WARP: main process generates a personal WARP
  // WireGuard profile (no account) and connects it via the service.
  warpWgConnect: (killSwitch) => ipcRenderer.invoke("wicked:warp-wg-connect", killSwitch === true),
  torStartBridges: (bridges) => ipcRenderer.invoke("wicked:tor-start-bridges", String(bridges ?? "")),
  appsDetect: () => ipcRenderer.invoke("wicked:apps-detect"),
  enginesStatus: () => ipcRenderer.invoke("wicked:engines-status"),
  openVpnStart: (config) => ipcRenderer.invoke("wicked:openvpn-start", String(config ?? "")),
  openVpnStatus: () => ipcRenderer.invoke("wicked:openvpn-status"),
  openVpnStop: () => ipcRenderer.invoke("wicked:openvpn-stop"),
  amneziaStart: (config) => ipcRenderer.invoke("wicked:amnezia-start", String(config ?? "")),
  amneziaStatus: () => ipcRenderer.invoke("wicked:amnezia-status"),
  amneziaStop: () => ipcRenderer.invoke("wicked:amnezia-stop"),
  nativeConnect: (json) => ipcRenderer.invoke("wicked:native-connect", String(json ?? "")),
  nativeStatus: (kind) => ipcRenderer.invoke("wicked:native-status", String(kind ?? "")),
  nativeDisconnect: (kind) => ipcRenderer.invoke("wicked:native-disconnect", String(kind ?? "")),
  // v0.5.5 proxy engines: kind shadowsocks|xray|hysteria + link (holds
  // credentials; local service only, never stored by the UI).
  proxyStart: (kind, uri) => ipcRenderer.invoke("wicked:proxy-start", String(kind ?? ""), String(uri ?? "")),
  proxyStatus: (kind) => ipcRenderer.invoke("wicked:proxy-status", String(kind ?? "")),
  proxyStop: (kind) => ipcRenderer.invoke("wicked:proxy-stop", String(kind ?? "")),
  // v0.5.6 VpnHood: key -> DPAPI vault only; connect needs consent flag.
  vpnhoodProvision: (key) => ipcRenderer.invoke("wicked:vpnhood-provision", String(key ?? "")),
  vpnhoodConnect: (consent) => ipcRenderer.invoke("wicked:vpnhood-connect", consent === true),
  vpnhoodStatus: () => ipcRenderer.invoke("wicked:vpnhood-status"),
  // v0.5.7 system proxy (OFF default, restore on off) + split staging.
  systemProxy: (action, port, kind) => ipcRenderer.invoke("wicked:system-proxy",
    String(action ?? ""), Number(port ?? 0), String(kind ?? "")),
  splitApply: (json) => ipcRenderer.invoke("wicked:split-apply", String(json ?? "")),
  // v0.5.9 Simple Connect: big CONNECT auto path + one-click home setup
  // (UAC admin prompt, consent required). Config goes to the service
  // DPAPI vault only; simpleStatus returns the kind, never the config.
  homeSetup: (kind, consent) => ipcRenderer.invoke("wicked:home-setup", String(kind ?? ""), consent === true),
  homePeerConnect: () => ipcRenderer.invoke("wicked:home-peer-connect"),
  vpnhoodProvisionFile: () => ipcRenderer.invoke("wicked:vpnhood-provision-file"),
  simpleStatus: () => ipcRenderer.invoke("wicked:simple-status"),
  simpleDisconnect: () => ipcRenderer.invoke("wicked:simple-disconnect"),
  simpleSave: (kind, config) => ipcRenderer.invoke("wicked:simple-save", String(kind ?? ""), String(config ?? "")),
  simpleConnect: (consent, killSwitch) => ipcRenderer.invoke("wicked:simple-connect", consent === true, killSwitch === true),
  simpleForget: () => ipcRenderer.invoke("wicked:simple-forget"),
  provisionConnect: (accountNumber, backendUrl, killSwitch, options) =>
    ipcRenderer.invoke("wicked:provision-connect", String(accountNumber ?? ""), String(backendUrl ?? ""), killSwitch === true,
      options && typeof options === "object" ? options : {}),
  accountStatus: () => ipcRenderer.invoke("wicked:account-status"),
  // v0.8.9 auto-update: check on open (toggleable), download/install click-only.
  updateStatus: () => ipcRenderer.invoke("wicked:update-status"),
  updateCheck: () => ipcRenderer.invoke("wicked:update-check"),
  updateDownload: () => ipcRenderer.invoke("wicked:update-download"),
  updateInstall: () => ipcRenderer.invoke("wicked:update-install"),
  updateSetAutoCheck: (enabled) => ipcRenderer.invoke("wicked:update-set-auto-check", enabled === true),
  onUpdateStatus: (cb) => {
    const listener = (_e, status) => { try { cb(status); } catch {} };
    ipcRenderer.on("wicked:update-status-push", listener);
    return () => ipcRenderer.removeListener("wicked:update-status-push", listener);
  }
}));
