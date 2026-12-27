import path from 'node:path';
import process from 'node:process';
import { pathToFileURL, URL } from 'node:url';
import { app, ipcMain, Menu, Notification } from 'electron';
import { localWindow, reveal } from '../windows.mjs';
import { readCourses } from './learner.mjs';
import { CourseWatch } from './watch.mjs';

const settings = path.join(import.meta.dirname, 'settings.html');
const hidden = process.argv.includes('--hidden');
const sites = new WeakMap();
const editors = new WeakMap();

function showNotice(host, title, clicked) {
  if (hidden) {
    return { close() {} };
  }
  const notice = new Notification({ title, body: host });
  notice.once('click', clicked);
  notice.show();
  return notice;
}

function stopOnSignOut(page, watch) {
  const cookies = page.session.cookies;
  function changed(_event, cookie, cause, removed) {
    if (
      removed &&
      cause !== 'overwrite' &&
      ['lms_company', 'lms_refresh_token'].includes(cookie.name)
    ) {
      watch.stop();
    }
  }
  cookies.on('changed', changed);
  page.on('did-start-navigation', (event) => {
    if (
      event.isMainFrame &&
      /\/(auth|sign-in|sign-out|logout)(\/|$)/.test(new URL(event.url).pathname)
    ) {
      watch.stop();
    }
  });
  page.once('destroyed', () => {
    cookies.off('changed', changed);
    watch.stop();
  });
}

export function attachReminders(win, address) {
  const page = win.webContents;
  const { origin, host } = new URL(address);
  const watch = new CourseWatch({
    read: () => readCourses(page, origin),
    show: (title, clicked) => showNotice(host, title, clicked),
    open: (route) => {
      if (!win.isDestroyed()) {
        reveal(win);
        void win.loadURL(origin + route).catch(() => {});
      }
    },
  });
  const site = { watch, address };
  sites.set(win, site);
  stopOnSignOut(page, watch);
  win.once('closed', () => site.editor?.destroy());
}

function configure(_item, owner) {
  const site = sites.get(owner);
  if (!site) {
    return;
  }
  if (site.editor) {
    reveal(site.editor);
    return;
  }
  const win = localWindow('Course notifications', path.join(import.meta.dirname, 'settings.cjs'), {
    parent: owner,
    width: 610,
    height: 740,
  });
  site.editor = win;
  editors.set(win.webContents, site);
  win.setMenuBarVisibility(false);
  win.once('closed', () => {
    site.editor = undefined;
  });
  void win.loadFile(settings);
}

export const notificationMenu = {
  id: 'course-notifications',
  label: 'Course notifications…',
  enabled: false,
  click: configure,
};

function fromEditor(event) {
  const site = editors.get(event.sender);
  if (
    !site ||
    event.senderFrame !== event.sender.mainFrame ||
    event.senderFrame.url !== pathToFileURL(settings).href
  ) {
    throw new Error('Only the local settings window can use this action.');
  }
  return site;
}

export function registerSettings() {
  const item = Menu.getApplicationMenu().getMenuItemById(notificationMenu.id);
  app.on('browser-window-focus', (_event, win) => {
    item.enabled = sites.has(win);
  });
  ipcMain.handle('get-reminders', (event) => {
    const { address, watch } = fromEditor(event);
    return { address, options: watch.preferences() };
  });
  ipcMain.handle('save-reminders', async (event, options) => {
    const { watch } = fromEditor(event);
    if (options?.enabled && !hidden && !Notification.isSupported()) {
      return 'Desktop notifications are unavailable on this computer.';
    }
    return watch.save(options);
  });
}
