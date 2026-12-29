/* global require */
// eslint-disable-next-line @typescript-eslint/no-require-imports -- Sandboxed preload.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('calendar', {
  link: (action) => ipcRenderer.invoke('calendar-link', action),
  event: (fields) => ipcRenderer.invoke('learning-time', fields),
});
