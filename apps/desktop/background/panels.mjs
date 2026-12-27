import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { app, ipcMain, Menu } from 'electron';
import { dismissQuick } from '../quick/desktop.mjs';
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

export function panel(site, name, title, file, { inactive = false, preload = file, ...size }) {
  if (site[name]) {
    reveal(site[name]);
    return site[name];
  }
  const win = localWindow(
    title,
    preload + '.cjs',
    { minWidth: 350, minHeight: 320, ...size },
    inactive,
  );
  site[name] = win;
  win.setMenuBarVisibility(false);
  pages.set(win.webContents, site);
  win.once('closed', () => {
    site[name] = undefined;
  });
  void win.loadFile(file + '.html');
  return win;
}

const schedule = path.join(import.meta.dirname, 'schedule');
const editor = path.join(import.meta.dirname, 'notifications');

export function today(site, bounds) {
  site.today?.webContents.send('refresh-today');
  const win = panel(site, 'today', 'Today and next', schedule, {
    width: 490,
    height: 640,
    preload: path.resolve(import.meta.dirname, '../today/today'),
  });
  if (bounds) {
    place(win, bounds);
  }
}

export function notifications(site) {
  panel(site, 'editor', 'Notifications', editor, {
    width: 500,
    height: 740,
    preload: path.resolve(import.meta.dirname, '../reminders/settings'),
  });
}

export function closePanels(site) {
  dismissQuick(site.window ?? site);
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
  scheduleAction('list', async (site) => ({
    rows: await site.monitor.list(),
    name: site.label || 'Your LMS',
  }));
  scheduleAction('open', ({ monitor }, key) => monitor.choose(key));
  scheduleAction('remind', ({ monitor }, key, at) => monitor.choose(key, at));
  scheduleAction('remove', ({ monitor }, key) => monitor.cancel(key));
  localAction('get-reminders', editor + '.html', ({ label, monitor }) => ({
    name: label || 'Your LMS',
    options: monitor.preferences(),
  }));
  localAction('save-reminders', editor + '.html', ({ monitor }, options) => monitor.save(options));
}
