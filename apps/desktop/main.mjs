import path from 'node:path';
import process from 'node:process';
import { pathToFileURL, URL } from 'node:url';
import { app, ipcMain, Menu } from 'electron';
import { attachQuick, quickMenu, registerQuick } from './quick/desktop.mjs';
import { siteAddress } from './address.mjs';
import { createWindow, loadSite, localWindow, reveal } from './windows.mjs';
import { attachReminders, notificationMenu, registerSettings } from './reminders/desktop.mjs';
import { registerToday, todayMenu } from './today/desktop.mjs';

app.enableSandbox();
app.setName('Your LMS');

const launcher = path.join(import.meta.dirname, 'launcher.html');
const sites = new Map();
let chooser;
let pending;
let quitting = false;

function selectSite() {
  if (chooser) {
    reveal(chooser);
    return;
  }
  const win = localWindow(app.name, path.join(import.meta.dirname, 'preload.cjs'));
  chooser = win;
  win.once('closed', () => {
    chooser = undefined;
    pending?.destroy();
  });
  void win.loadFile(launcher);
}

async function connect(value) {
  const address = siteAddress(value);
  if (!address) {
    return 'Enter your LMS home address, like https://learn.example.com. Leave out sign-in details.';
  }
  if (pending) {
    return 'Please wait for the other site to open.';
  }
  let win = sites.get(address);
  if (!win) {
    win = createWindow(new URL(address).host + ' — ' + app.name);
    pending = win;
    const success = await loadSite(win, address);
    pending = undefined;
    if (!success) {
      if (!win.isDestroyed()) {
        win.destroy();
      }
      return 'Couldn’t open this LMS. Check the address and your connection, then try again.';
    }
    sites.set(address, win);
    attachQuick(win, address);
    attachReminders(win, address);
    win.once('closed', () => {
      sites.delete(address);
      if (!quitting && !sites.size) {
        selectSite();
      }
    });
  }
  reveal(win);
  chooser.hide();
  return null;
}

function fromLauncher(channel, handler) {
  ipcMain.handle(channel, (event, ...args) => {
    const page = chooser?.webContents;
    if (
      !page ||
      event.sender !== page ||
      event.senderFrame !== page.mainFrame ||
      event.senderFrame.url !== pathToFileURL(launcher).href
    ) {
      throw new Error('Only the site selector can use this action.');
    }
    return handler(...args);
  });
}

function makeMenu() {
  const mac = process.platform === 'darwin';
  return Menu.buildFromTemplate([
    ...(mac ? [{ role: 'appMenu' }] : []),
    {
      label: 'File',
      submenu: [
        { label: 'Open or switch LMS…', accelerator: 'CmdOrCtrl+L', click: selectSite },
        ...quickMenu,
        todayMenu,
        notificationMenu,
        { type: 'separator' },
        { role: 'close' },
        ...(!mac ? [{ role: 'quit' }] : []),
      ],
    },
    { role: 'editMenu' },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { role: 'togglefullscreen' },
      ],
    },
    { role: 'windowMenu' },
  ]);
}

app.on('before-quit', () => {
  quitting = true;
});
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.whenReady().then(() => {
  Menu.setApplicationMenu(makeMenu());
  registerSettings();
  registerToday();
  fromLauncher('connect', connect);
  fromLauncher('addresses', () => [...sites.keys()]);
  app.on('activate', () => {
    if (!sites.size) {
      selectSite();
    }
  });
  selectSite();
  registerQuick(selectSite, chooser);
});
