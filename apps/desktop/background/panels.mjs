import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { app, ipcMain, Menu } from 'electron';
import { localWindow, reveal } from '../windows.mjs';
import { place } from './tray.mjs';

const pages = new WeakMap();
const owners = new WeakMap();

export function owner(win, site) {
  owners.set(win, site);
}

export function localAction(channel, file, handler) {
  const expected = pathToFileURL(file).href;
  ipcMain.handle(channel, (event, ...args) => {
    const page = pages.get(event.sender);
    if (
      !page ||
      event.senderFrame !== event.sender.mainFrame ||
      event.senderFrame.url !== expected
    ) {
      throw new Error('Only the local window can use this action.');
    }
    return handler(page, ...args);
  });
}

export function panel(site, name, title, file, { inactive = false, ...size }) {
  if (site[name]) {
    reveal(site[name]);
    return site[name];
  }
  const win = localWindow(
    title,
    file + '.cjs',
    { minWidth: 350, minHeight: 320, ...size },
    inactive,
  );
  site[name] = win;
  win.setMenuBarVisibility(false);
  pages.set(win.webContents, site);
  win.once('closed', () => {
    site[name] = undefined;
  });
  // The original panels describe window-scoped reminders. Omit those two hints
  // when the same bundled pages are used with a persistent monitor.
  if (file === editor || file === schedule) {
    win.webContents.on('dom-ready', () => {
      void win.webContents.insertCSS('.master small, #when + p {display:none}');
    });
  }
  void win.loadFile(file + '.html');
  return win;
}

const schedule = path.resolve(import.meta.dirname, '../today/today');
const editor = path.resolve(import.meta.dirname, '../reminders/settings');

export function today(site, bounds) {
  site.today?.webContents.send('refresh-today');
  const win = panel(site, 'today', 'Today and next', schedule, { width: 490, height: 590 });
  if (bounds) {
    place(win, bounds);
  }
}

export function notifications(site) {
  panel(site, 'editor', 'Course notifications', editor, { width: 610, height: 740 });
}

export function closePanels(site) {
  site.today?.destroy();
  site.editor?.destroy();
}

function menu(id, label, show) {
  return {
    id,
    label,
    enabled: false,
    click: (_item, win) => {
      const site = owners.get(win);
      if (site) {
        show(site);
      }
    },
  };
}

export const todayMenu = menu('today-and-next', 'Today and next', today);
export const notificationMenu = menu(
  'course-notifications',
  'Course notifications…',
  notifications,
);

export function registerPanels() {
  const menu = Menu.getApplicationMenu();
  app.on('browser-window-focus', (_event, win) => {
    for (const { id } of [todayMenu, notificationMenu]) {
      menu.getMenuItemById(id).enabled = owners.has(win);
    }
  });
  const scheduleAction = (name, handler) =>
    localAction('today-' + name, schedule + '.html', handler);
  scheduleAction('list', async ({ data, monitor }) => ({
    address: data.address,
    rows: await monitor.list(),
  }));
  scheduleAction('open', ({ monitor }, key) => monitor.choose(key));
  scheduleAction('remind', ({ monitor }, key, at) => monitor.choose(key, at));
  scheduleAction('remove', ({ monitor }, key) => monitor.cancel(key));
  localAction('get-reminders', editor + '.html', ({ data, monitor }) => ({
    address: data.address,
    options: monitor.preferences(),
  }));
  localAction('save-reminders', editor + '.html', ({ monitor }, options) => monitor.save(options));
}
