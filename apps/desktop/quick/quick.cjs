/* global require */
// eslint-disable-next-line @typescript-eslint/no-require-imports -- Sandboxed preload.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('quick', {
  reset: (fn) => {
    ipcRenderer.on('reset', (_event, name) => fn(name));
  },
  find: (value) => ipcRenderer.invoke('find', value),
  visit: (index) => ipcRenderer.invoke('visit', index),
  signIn: () => ipcRenderer.invoke('signIn'),
  dismiss: () => ipcRenderer.invoke('dismiss'),
});
