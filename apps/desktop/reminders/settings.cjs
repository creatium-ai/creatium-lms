/* global require */
// eslint-disable-next-line @typescript-eslint/no-require-imports -- Electron sandboxed preloads use CommonJS.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('reminders', {
  read: () => ipcRenderer.invoke('get-reminders'),
  save: (options) => ipcRenderer.invoke('save-reminders', options),
});
