/* global require */
// eslint-disable-next-line @typescript-eslint/no-require-imports -- Sandboxed preload.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('today', {
  size: (height) => ipcRenderer.invoke('today-size', height),
  list: () => ipcRenderer.invoke('today-list'),
  home: () => ipcRenderer.invoke('today-home'),
  open: (key) => ipcRenderer.invoke('today-open', key),
  remind: (key, when) => ipcRenderer.invoke('today-remind', key, when),
  remove: (key) => ipcRenderer.invoke('today-remove', key),
  onRefresh: (refresh) => {
    ipcRenderer.on('refresh-today', () => refresh());
  },
});
