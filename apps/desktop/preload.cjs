/* global require */
// eslint-disable-next-line @typescript-eslint/no-require-imports -- Sandboxed Electron preloads use CommonJS.
const { contextBridge, ipcRenderer } = require('electron');

// Installed only on the local launcher. No general-purpose IPC or Electron objects.
contextBridge.exposeInMainWorld('desktop', {
  name: () => ipcRenderer.invoke('app-name'),
  connect: (address) => ipcRenderer.invoke('connect', address),
  addresses: () => ipcRenderer.invoke('addresses'),
});
