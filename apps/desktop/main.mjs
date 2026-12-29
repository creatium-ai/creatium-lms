import path from 'node:path';
import process from 'node:process';
import { name } from './brand.mjs';
import { fromPage, titleBar } from './chrome/frame.mjs';
import { siteWindow } from './chrome/site.mjs';
import { attachBar } from './chrome/bar.mjs';
import { viewActions } from './chrome/actions.mjs';
import { app, dialog, ipcMain, Menu } from 'electron';
import { checkUpdates } from './updates/desktop.mjs';
import { attachQuick, quickMenu, registerQuick } from './quick/desktop.mjs';
import { siteAddress } from './address.mjs';
import { loadSite, localWindow, reveal } from './windows.mjs';
import { calendarMenu, registerCalendar } from './calendar/desktop.mjs';
import { Background } from './background/desktop.mjs';
import { notificationMenu, todayMenu } from './background/panels.mjs';

app.enableSandbox();
if (!app.isPackaged) {
  app.setName(name);
}

const launcher = path.join(import.meta.dirname, 'launcher.html');
const sites = new Map();
let chooser;
let pending;
const background = new Background(connect, selectSite);

function selectSite() {
  if (chooser) {
    reveal(chooser);
    return;
  }
  const win = localWindow(app.name, path.join(import.meta.dirname, 'preload.cjs'), {
    width: 1040,
    height: 520,
    minWidth: 320,
    minHeight: 320,
    ...titleBar(),
  });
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
    win = siteWindow(background.prepare(address), background.data.size);
    pending = win;
    const success = await loadSite(win, address);
    pending = undefined;
    if (!success) {
      background.failed(address);
      if (!win.isDestroyed()) {
        win.destroy();
      }
      return 'Couldn’t open this LMS. Check the address and your connection, then try again.';
    }
    sites.set(address, win);
    const site = background.attach(win, address);
    attachQuick(win, site);
    await attachBar(win, site, background);
    win.once('closed', () => sites.delete(address));
  }
  reveal(win);
  if (process.argv.includes('--hidden')) {
    chooser?.hide();
  } else {
    chooser?.close();
  }
  return null;
}

function fromLauncher(channel, handler) {
  ipcMain.handle(channel, (event, ...args) => {
    const page = chooser?.webContents;
    if (!fromPage(event, page, launcher)) {
      throw new Error('Only the site selector can use this action.');
    }
    return handler(...args);
  });
}

function makeMenu() {
  const mac = process.platform === 'darwin';
  return Menu.buildFromTemplate([
    ...(mac ? [{ role: /** @type {const} */ ('appMenu') }] : []),
    {
      label: 'File',
      submenu: [
        { label: 'Open or switch LMS…', accelerator: 'CmdOrCtrl+L', click: selectSite },
        ...quickMenu,
        todayMenu,
        notificationMenu,
        calendarMenu,
        { label: 'Settings…', click: () => background.settings() },
        { type: 'separator' },
        { role: 'close' },
        ...(!mac ? [{ role: /** @type {const} */ ('quit') }] : []),
      ],
    },
    { role: 'editMenu' },
    {
      label: 'View',
      submenu: [...viewActions(), { role: 'togglefullscreen' }],
    },
    { role: 'windowMenu' },
  ]);
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.whenReady().then(async () => {
    if (await checkUpdates()) {
      return;
    }
    Menu.setApplicationMenu(makeMenu());
    registerCalendar(sites, (address) => background.settings('calendar', background.find(address)));
    fromLauncher('app-name', () => app.name);
    fromLauncher('connect', connect);
    fromLauncher('addresses', () => background.labels());
    background.start();
    registerQuick(background, chooser);
    const { readOnly, backup } = background.store;
    if (readOnly) {
      void dialog.showMessageBox({
        message: 'Could not load LMS settings. Changes will not be saved.',
      });
    } else if (backup) {
      void dialog.showMessageBox({
        message: 'Some LMS settings were damaged. We saved a copy here.',
        detail: backup,
      });
    }
  });
}
