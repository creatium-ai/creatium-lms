import { pageOf } from './chrome/page.mjs';
import { lockPage } from './chrome/frame.mjs';
import { icon } from './brand.mjs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import process from 'node:process';
import { app, BrowserWindow, dialog, systemPreferences } from 'electron';
import { handleDownloads } from './downloads.mjs';
import { lessonPermissions } from './permissions.mjs';
import { guardUnloads } from './unload.mjs';

const unloads = guardUnloads(app, dialog);
export const isQuitting = unloads.isQuitting;

function permissions(win, site) {
  const page = pageOf(win);
  if (!site) {
    page.session.setPermissionRequestHandler((_page, _permission, respond) => respond(false));
    page.session.setPermissionCheckHandler(() => false);
    return;
  }
  const mac = process.platform === 'darwin';
  lessonPermissions(page, site.data, {
    ask: (options, sender) =>
      dialog.showMessageBox(BrowserWindow.fromWebContents(sender) ?? win, options),
    commit: site.commit,
    granted: (device) => !mac || systemPreferences.getMediaAccessStatus(device) === 'granted',
    system: (device) => !mac || systemPreferences.askForMediaAccess(device),
  });
}

let capture;
export function captureOffScreen() {
  capture = { x: -30000, y: -30000, focusable: false, skipTaskbar: true, alwaysOnTop: false };
}

export function createWindow(title, preload, size = {}) {
  const win = new BrowserWindow({
    title,
    icon: path.resolve(import.meta.dirname, icon),
    width: 1180,
    height: 780,
    minWidth: 480,
    minHeight: 530,
    ...size,
    ...capture,
    show: false,
    backgroundColor: '#fdfbf7',
    webPreferences: {
      partition: 'lms-' + randomUUID(),
      preload,
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      backgroundThrottling: !process.argv.includes('--hidden'),
      webviewTag: false,
    },
  });
  if (process.platform === 'win32') {
    win.setMenuBarVisibility(false);
  }
  securePage(win, undefined);
  win.on('page-title-updated', (event) => event.preventDefault());
  return win;
}

export function securePage(win, site) {
  unloads.watch(win);
  permissions(win, site);
  handleDownloads(win, site?.data.address, dialog);
}

export function localWindow(title, preload, size, inactive = false) {
  const win = createWindow(title, preload, size);
  lockPage(win.webContents);
  win.once('ready-to-show', () => reveal(win, inactive));
  return win;
}

export function reveal(win, inactive = false) {
  if (process.argv.includes('--hidden')) {
    return;
  }
  if (capture) {
    win.setPosition(capture.x, capture.y);
    win.showInactive();
    return;
  }
  if (inactive) {
    win.showInactive();
    return;
  }
  if (win.isMinimized()) {
    win.restore();
  }
  win.show();
  win.focus();
}

export { loadSite, restrictNavigation } from './navigation.mjs';
