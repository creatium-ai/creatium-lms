import path from 'node:path';
import { pathToFileURL, URL } from 'node:url';
import { app, ipcMain, Menu } from 'electron';
import { localWindow, reveal } from '../windows.mjs';
import { readCourses } from '../reminders/learner.mjs';
import { Schedule } from './schedule.mjs';

const local = path.join(import.meta.dirname, 'today.html');
const sites = new WeakMap();
const panels = new WeakMap();

function show(owner, highlight) {
  const site = sites.get(owner);
  if (!site || owner.isDestroyed()) {
    return;
  }
  site.highlight = highlight;
  if (site.panel) {
    site.panel.webContents.send('refresh-today');
    reveal(site.panel, Boolean(highlight));
    return;
  }
  const panel = localWindow(
    'Today and next',
    path.join(import.meta.dirname, 'today.cjs'),
    {
      width: 600,
      height: 700,
      parent: owner,
    },
    Boolean(highlight),
  );
  site.panel = panel;
  panels.set(panel.webContents, site);
  panel.setMenuBarVisibility(false);
  panel.once('closed', () => {
    site.panel = undefined;
  });
  void panel.loadFile(local);
}

export function attachToday(owner, address, open) {
  const { origin } = new URL(address);
  const schedule = new Schedule({
    read: () => readCourses(owner.webContents, origin, true),
    open,
    present: (key) => show(owner, key),
  });
  const site = { schedule, address };
  sites.set(owner, site);
  return () => {
    schedule.stop();
    if (site.panel && !site.panel.isDestroyed()) {
      site.panel.destroy();
    }
  };
}

export const todayMenu = {
  id: 'today-and-next',
  label: 'Today and next',
  enabled: false,
  click: (_item, owner) => show(owner),
};

function sender(event) {
  const site = panels.get(event.sender);
  if (
    !site ||
    event.senderFrame !== event.sender.mainFrame ||
    event.senderFrame.url !== pathToFileURL(local).href
  ) {
    throw new Error('Only the local schedule can perform this action.');
  }
  return site;
}

export function registerToday() {
  const item = Menu.getApplicationMenu().getMenuItemById(todayMenu.id);
  app.on('browser-window-focus', (_event, win) => {
    item.enabled = sites.has(win);
  });
  ipcMain.handle('today-list', async (event) => {
    const site = sender(event);
    const rows = await site.schedule.list();
    const { address, highlight } = site;
    site.highlight = undefined;
    return { rows, address, highlight };
  });
  ipcMain.handle('today-open', (event, key) => sender(event).schedule.visit(key));
  ipcMain.handle('today-remind', (event, key, when) => sender(event).schedule.remind(key, when));
  ipcMain.handle('today-remove', (event, key) => sender(event).schedule.remove(key));
}
