/* global require */
// eslint-disable-next-line @typescript-eslint/no-require-imports -- Electron's sandbox requires CommonJS.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('notice', {
  read: () => ipcRenderer.invoke('notice-text'),
  open: (later) => ipcRenderer.invoke('notice-open', later),
  size: (height) => ipcRenderer.invoke('notice-size', height),
});
