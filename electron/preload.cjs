const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("wickedDesktop", Object.freeze({
  status: () => ipcRenderer.invoke("wicked:status"),
  connect: (profileId) => ipcRenderer.invoke("wicked:connect", profileId),
  disconnect: () => ipcRenderer.invoke("wicked:disconnect"),
  probe: (host, port) => ipcRenderer.invoke("wicked:probe", host, port)
}));
