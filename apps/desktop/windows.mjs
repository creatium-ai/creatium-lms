import { randomUUID } from 'node:crypto';
import process from 'node:process';
import { clearTimeout, setTimeout } from 'node:timers';
import { URL } from 'node:url';
import { app, BrowserWindow, dialog, shell, systemPreferences } from 'electron';
import { destination } from './address.mjs';
import { HostedAuth } from './auth.mjs';
import { handleDownloads } from './downloads.mjs';
import { handleNewWindows } from './lessons.mjs';
import { lessonPermissions } from './permissions.mjs';
import { guardUnloads } from './unload.mjs';

const unloads = guardUnloads(app, dialog);
export const isQuitting = unloads.isQuitting;

function permissions(win, site) {
  const page = win.webContents;
  if (!site) {
    page.session.setPermissionRequestHandler((_page, _permission, respond) => respond(false));
    page.session.setPermissionCheckHandler(() => false);
    return;
  }
  const mac = process.platform === 'darwin';
  lessonPermissions(page, site.data, {
    ask: (options, sender) => dialog.showMessageBox(BrowserWindow.fromWebContents(sender), options),
    commit: site.commit,
    granted: (device) => !mac || systemPreferences.getMediaAccessStatus(device) === 'granted',
    system: (device) => !mac || systemPreferences.askForMediaAccess(device),
  });
}

export function createWindow(title, preload, size = {}, site) {
  const win = new BrowserWindow({
    title,
    width: 1180,
    height: 780,
    minWidth: 480,
    minHeight: 530,
    ...size,
    show: false,
    backgroundColor: '#fdfbf7',
    webPreferences: {
      partition: site?.partition ?? 'lms-' + randomUUID(),
      preload,
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      backgroundThrottling: !process.argv.includes('--hidden'),
      webviewTag: false,
    },
  });
  unloads.watch(win);
  permissions(win, site);
  handleDownloads(win, site?.data.address, dialog);
  win.on('page-title-updated', (event) => event.preventDefault());
  return win;
}

export function localWindow(title, preload, size, inactive = false) {
  const win = createWindow(title, preload, size);
  win.webContents.on('will-navigate', (event) => event.preventDefault());
  win.webContents.on('will-redirect', (event) => event.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.once('ready-to-show', () => reveal(win, inactive));
  return win;
}

export function reveal(win, inactive = false) {
  if (process.argv.includes('--hidden')) {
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

function browserPrompt(win) {
  let active = false;
  return async (url) => {
    if (active || !win.isVisible()) {
      return;
    }
    active = true;
    try {
      const target = new URL(url);
      const { response } = await dialog.showMessageBox(win, {
        type: 'question',
        message: 'Open in your browser?',
        detail: 'This link goes outside your LMS to ' + target.origin + '.',
        buttons: ['Cancel', 'Open in browser'],
        defaultId: 0,
        cancelId: 0,
      });
      if (response === 1 && !win.isDestroyed()) {
        await shell.openExternal(target.href);
      }
    } catch {
      if (!win.isDestroyed()) {
        dialog.showErrorBox(app.name, 'Could not open your browser.');
      }
    } finally {
      active = false;
    }
  };
}

function trackAuth(win, origin, address) {
  const page = win.webContents;
  const auth = new HostedAuth(origin, () => void page.loadURL(address).catch(() => {}));
  const { webRequest } = page.session;
  const filter = { urls: ['<all_urls>'], types: ['mainFrame'] };
  webRequest.onBeforeRequest(filter, (request, respond) => {
    respond({ cancel: request.webContentsId === page.id && !auth.request(request) });
  });
  page.on('did-navigate', (_event, url, status) => {
    auth.committed(url, status);
    const target = new URL(url);
    win.setTitle(target.host);
  });
  page.once('destroyed', () => {
    auth.reset();
    webRequest.onBeforeRequest(null);
  });
  return auth;
}

function googlePrompt(win, origin, address) {
  let active = false;
  return async () => {
    if (active) {
      return;
    }
    active = true;
    try {
      await dialog.showMessageBox(win, {
        type: 'info',
        message: 'Google sign-in is unavailable in this app.',
        buttons: ['Choose another way to sign in'],
      });
      if (!win.isDestroyed() && destination(origin, win.webContents.getURL()) !== 'inside') {
        await win.loadURL(address).catch(() => {});
      }
    } finally {
      active = false;
    }
  };
}

export function restrictNavigation(win, origin, address) {
  const page = win.webContents;
  const prompt = browserPrompt(win);
  const google = googlePrompt(win, origin, address);
  const auth = trackAuth(win, origin, address);
  function navigate(event, redirect) {
    const action = auth.navigation(event.url, redirect);
    if (action !== 'inside') {
      event.preventDefault();
    }
    if (action === 'google') {
      void google();
    } else if (!redirect && action === 'browser') {
      void prompt(event.url);
    }
  }
  page.on('will-navigate', (event) => navigate(event, false));
  page.on('will-redirect', (event) => {
    if (event.isMainFrame) {
      navigate(event, true);
    }
  });
  handleNewWindows(win, origin, prompt);
  return auth;
}

export async function loadSite(win, address) {
  const page = win.webContents;
  const origin = new URL(address).origin;
  const auth = restrictNavigation(win, origin, address);
  let status = 0;
  page.once('did-navigate', (_event, _url, code) => {
    status = code;
  });
  const timer = setTimeout(() => {
    if (!win.isDestroyed()) {
      page.stop();
    }
  }, 20000);
  try {
    await win.loadURL(address);
    return (
      !win.isDestroyed() &&
      status >= 200 &&
      status < 400 &&
      (destination(origin, page.getURL()) === 'inside' || auth.isHosted(page.getURL()))
    );
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}
