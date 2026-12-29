import path from 'node:path';
import process from 'node:process';
import { name } from './brand.mjs';
import { titleBar } from './chrome/frame.mjs';
import { siteWindow } from './chrome/site.mjs';
import { attachBar } from './chrome/bar.mjs';
import { firstLoad } from './chrome/start.mjs';
import { viewActions } from './chrome/actions.mjs';
import { app, dialog, Menu } from 'electron';
import { checkUpdates } from './updates/desktop.mjs';
import { attachQuick, quickMenu, registerQuick } from './quick/desktop.mjs';
import { siteAddress } from './address.mjs';
import { loadSite, localWindow, reveal } from './windows.mjs';
import { calendarMenu, registerCalendar } from './calendar/desktop.mjs';
import { Background } from './background/desktop.mjs';
import { notificationMenu, todayMenu } from './background/panels.mjs';
import { buildHome } from './build-home.mjs';
import { initialHome } from './provision.mjs';
import { refreshBrand, updateIdentity } from './identity.mjs';

app.enableSandbox();
if (!app.isPackaged) {
  app.setName(name);
}

const sites = new Map();
let waiting;
const background = new Background(connect, waitForSetup);
const portable = process.env.PORTABLE_EXECUTABLE_FILE;

function waitForSetup() {
  if (background.active()) {
    return background.open();
  }
  if (waiting) {
    return reveal(waiting);
  }
  waiting = localWindow(app.name, undefined, {
    width: 500,
    height: 300,
    minWidth: 320,
    minHeight: 240,
    ...titleBar(),
  });
  waiting.once('closed', () => {
    waiting = undefined;
  });
  void waiting.loadFile(path.join(import.meta.dirname, 'waiting.html'));
}

async function connect(value) {
  const address = siteAddress(value);
  if (!address) {
    return 'Invalid LMS.';
  }
  const previous = background.find(address);
  if (previous?.window) {
    reveal(previous.window);
    await previous.opening;
    return null;
  }
  const win = siteWindow(background.prepare(address), background.data.size);
  sites.set(address, win);
  win.once('closed', () => sites.delete(address));
  const site = background.attach(win, address);
  site.phase = 'loading';
  attachQuick(win, site);
  win.on('focus', () => {
    if (Date.now() - site.refreshed > 300000) {
      void refreshBrand(site, background);
    }
  });
  site.opening = attachBar(win, site, background).then(() => {
    if (win.isDestroyed()) {
      return false;
    }
    reveal(win);
    waiting?.close();
    return firstLoad(site, loadSite, () => refreshBrand(site, background));
  });
  await site.opening;
  return null;
}

function makeMenu() {
  const mac = process.platform === 'darwin';
  return Menu.buildFromTemplate([
    ...(mac ? [{ role: /** @type {const} */ ('appMenu') }] : []),
    {
      label: 'File',
      submenu: [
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
    { label: 'View', submenu: [...viewActions(), { role: 'togglefullscreen' }] },
    { role: 'windowMenu' },
  ]);
}

function reportSettings({ readOnly, backup }) {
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
}

function diskChecked() {
  if (process.platform !== 'darwin' || !app.isPackaged) {
    return false;
  }
  if (background.data.checkedDisk) {
    return true;
  }
  background.data.checkedDisk = true;
  background.store.remember();
  return false;
}
async function start() {
  if (await checkUpdates()) {
    return;
  }
  Menu.setApplicationMenu(makeMenu());
  registerCalendar(sites, (address) => background.settings('calendar', background.find(address)));
  background.start();
  background.changed = (removed) => updateIdentity(background, makeMenu, removed);
  background.changed();
  registerQuick(background);
  reportSettings(background.store);
  const sample = process.argv.includes('--sample-lesson') && app.isPackaged;
  const address = sample
    ? (await import('./packaging/sample.mjs')).address
    : await initialHome({
        packaged: app.isPackaged,
        args: process.argv,
        executable: process.execPath,
        platform: process.platform,
        portable,
        saved: background.addresses().length > 0,
        checkedDisk: diskChecked(),
        environment: app.isPackaged ? undefined : process.env.DESKTOP_LMS_URL,
        build: buildHome,
      });
  background.launch(address);
}

if (!app.requestSingleInstanceLock(portable ? { portable } : {})) {
  app.quit();
} else {
  app.whenReady().then(start);
}
