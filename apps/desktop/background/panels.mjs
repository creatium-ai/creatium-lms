import path from 'node:path';
import { fromPage } from '../chrome/frame.mjs';
import { app, ipcMain, Menu } from 'electron';
import { dismissQuick } from '../quick/desktop.mjs';
import { localWindow, reveal } from '../windows.mjs';
import { away } from './reader.mjs';
import { position, popover } from './popover.mjs';

const pages = new WeakMap();
const owners = new WeakMap();

export function owner(win, site) {
  owners.set(win, site);
}

export function localAction(channel, file, handler) {
  const files = [file].flat();
  ipcMain.handle(channel, (event, ...args) => {
    const entry = pages.get(event.sender);
    if (!entry || !files.includes(entry.file) || !fromPage(event, entry.sender, entry.file)) {
      throw new Error('Only the local window can use this action.');
    }
    return handler(entry.host, ...args);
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
    {
      minWidth: 350,
      minHeight: 320,
      ...((site.site ?? site).image && { icon: (site.site ?? site).image }),
      ...size,
    },
    inactive,
  );
  site[name] = win;
  win.setMenuBarVisibility(false);
  const sender = win.webContents;
  pages.set(sender, { sender, host: site, file: file + '.html' });
  win.once('closed', () => pages.delete(sender));
  win.once('closed', () => {
    site[name] = undefined;
  });
  void win.loadFile(file + '.html');
  return win;
}

const schedule = path.join(import.meta.dirname, 'schedule');
export function changePanel(win, file) {
  const entry = pages.get(win.webContents);
  // Revoke the previous pane before replacing it, even when switching
  // between two LMSs on the same HTML file.
  entry.file = undefined;
  win.webContents.once('did-navigate', () => {
    entry.file = file;
  });
  void win.loadFile(file).catch(() => {});
}

export function today(site, bounds, owner = undefined, highlight = undefined) {
  site.anchor = owner?.getContentBounds();
  site.trayBounds = bounds;
  site.highlight = highlight;
  const existing = site.today;
  const win = panel(site, 'today', 'Today and next', schedule, {
    ...popover(),
    parent: owner,
    preload: path.resolve(import.meta.dirname, '../today/today'),
  });
  if (existing) {
    win.webContents.send('refresh-today');
  } else {
    win.once('blur', () => win.close());
    win.webContents.on('before-input-event', (_, input) => {
      if (input.type === 'keyDown' && input.key === 'Escape') {
        win.close();
      }
    });
  }
  position(win, site, 232);
}

export function notifications(site) {
  site.settings('notifications');
}

export function closePanels(site) {
  dismissQuick(site.window ?? site);
  site.today?.destroy();
  site.invalidateSettings?.();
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

async function scheduleRows(site) {
  if (await away(site)) {
    return { name: site.label(), away: true };
  }
  const rows = await site.monitor.list();
  const name = site.label();
  return (await away(site)) ? { name, away: true } : { name, rows, highlight: site.highlight };
}

export function registerPanels() {
  app.on('browser-window-focus', (_event, win) => {
    for (const { id } of [todayMenu, notificationMenu]) {
      Menu.getApplicationMenu().getMenuItemById(id).enabled = owners.has(win);
    }
  });
  const scheduleAction = (name, handler) =>
    localAction('today-' + name, schedule + '.html', handler);
  scheduleAction('size', (site, height) => position(site.today, site, height));
  scheduleAction('list', scheduleRows);
  scheduleAction('home', (site) => site.openHome());
  scheduleAction('open', ({ monitor }, key) => monitor.choose(key));
  scheduleAction('remind', (site, key, at) => {
    site.highlight = undefined;
    return Number.isSafeInteger(at) && site.monitor.choose(key, at);
  });
  scheduleAction('remove', async (site, key) => {
    if (await away(site)) {
      return;
    }
    site.highlight = undefined;
    return site.monitor.cancel(key);
  });
}
