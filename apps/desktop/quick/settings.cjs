/* global require */
// eslint-disable-next-line @typescript-eslint/no-require-imports -- Sandboxed preload.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('binding', {
  read: () => ipcRenderer.invoke('shortcut'),
  save: (key) => ipcRenderer.invoke('bind', key),
});
