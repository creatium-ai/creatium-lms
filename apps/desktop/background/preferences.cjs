/* global require */
// eslint-disable-next-line @typescript-eslint/no-require-imports -- Electron's sandbox requires CommonJS.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('preferences', {
  read: () => ipcRenderer.invoke('desktop-preferences'),
  startup: (value) => ipcRenderer.invoke('desktop-startup', value),
  add: () => ipcRenderer.invoke('desktop-add'),
  remove: (address) => ipcRenderer.invoke('desktop-remove', address),
  notifications: (address) => ipcRenderer.invoke('desktop-editor', address),
});
