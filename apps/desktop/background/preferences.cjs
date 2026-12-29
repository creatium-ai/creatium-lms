/* global require, location */
// eslint-disable-next-line @typescript-eslint/no-require-imports -- Electron's sandbox requires CommonJS.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('settingsPane', {
  read: () => ipcRenderer.invoke('settings-pane'),
  open: (pane) => ipcRenderer.invoke('settings-open', pane),
});
const file = location.pathname.split('/').pop();
if (file === 'preferences.html') {
  contextBridge.exposeInMainWorld('preferences', {
    read: () => ipcRenderer.invoke('desktop-preferences'),
    device: (address, device, tool) => ipcRenderer.invoke('desktop-device', address, device, tool),
    startup: (value) => ipcRenderer.invoke('desktop-startup', value),
    remove: (address) => ipcRenderer.invoke('desktop-remove', address),
    notifications: (address) => ipcRenderer.invoke('desktop-editor', address),
  });
}
if (file === 'calendar.html') {
  contextBridge.exposeInMainWorld('calendar', {
    link: (action) => ipcRenderer.invoke('calendar-link', action),
    event: (fields) => ipcRenderer.invoke('learning-time', fields),
  });
}
if (file === 'settings.html') {
  contextBridge.exposeInMainWorld('binding', {
    read: () => ipcRenderer.invoke('shortcut'),
    save: (key) => ipcRenderer.invoke('bind', key),
  });
}
if (file === 'notifications.html') {
  contextBridge.exposeInMainWorld('reminders', {
    read: () => ipcRenderer.invoke('get-reminders'),
    home: () => ipcRenderer.invoke('reminders-home'),
    save: (options) => ipcRenderer.invoke('save-reminders', options),
  });
}
