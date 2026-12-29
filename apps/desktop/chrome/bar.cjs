/* global require */
// eslint-disable-next-line @typescript-eslint/no-require-imports -- Sandboxed Electron preload.
const { contextBridge, ipcRenderer } = require('electron');
const run = (action) => ipcRenderer.invoke('bar-action', action);
contextBridge.exposeInMainWorld('bar', {
  subscribe: (update, focus) => {
    ipcRenderer.on('bar-state', (_event, state) => update(state));
    ipcRenderer.on('focus-site', () => focus());
    return run('state').then(update);
  },
  back: () => run('back'),
  forward: () => run('forward'),
  reload: () => run('reload'),
  switch: () => run('switch'),
  find: () => run('find'),
  today: () => run('today'),
  settings: () => run('settings'),
});
