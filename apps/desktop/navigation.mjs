import { clearTimeout, setTimeout } from 'node:timers';
import { URL } from 'node:url';
import { destination } from './address.mjs';
import { HostedAuth } from './auth.mjs';
import { handleNewWindows } from './lessons.mjs';
import { app, dialog, shell } from 'electron';
import { pageOf, navigateTo } from './chrome/page.mjs';
const navigated = 'did-navigate';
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
  const page = pageOf(win);
  const auth = new HostedAuth(origin, () => void page.loadURL(address).catch(() => {}));
  const { webRequest } = page.session;
  const filter = { urls: ['<all_urls>'], types: ['mainFrame'] };
  webRequest.onBeforeRequest(filter, (request, respond) => {
    respond({ cancel: request.webContentsId === page.id && !auth.request(request) });
  });
  page.on(navigated, (_event, url, status) => {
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
      if (!win.isDestroyed() && destination(origin, pageOf(win).getURL()) !== 'inside') {
        await navigateTo(win, address).catch(() => {});
      }
    } finally {
      active = false;
    }
  };
}

export function restrictNavigation(win, origin, address) {
  const page = pageOf(win);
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

const guards = new WeakMap();
export async function loadSite(win, address) {
  const page = pageOf(win);
  const origin = new URL(address).origin;
  const auth = guards.get(win) ?? restrictNavigation(win, origin, address);
  guards.set(win, auth);
  let status = 0;
  const record = (_event, _url, code) => {
    status = code;
  };
  page.once(navigated, record);
  const timer = setTimeout(() => {
    if (!win.isDestroyed()) {
      page.stop();
    }
  }, 20000);
  try {
    await navigateTo(win, address);
    if (status >= 400) {
      return 'error';
    }
    const allowed =
      !win.isDestroyed() &&
      status >= 200 &&
      (destination(origin, page.getURL()) === 'inside' || auth.isHosted(page.getURL()));
    return allowed ? 'ready' : 'offline';
  } catch {
    return status >= 400 ? 'error' : 'offline';
  } finally {
    page.off(navigated, record);
    clearTimeout(timer);
  }
}
