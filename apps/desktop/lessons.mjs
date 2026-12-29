import { pageOf } from './chrome/page.mjs';
import process from 'node:process';
import { destination, webUrl } from './address.mjs';

const openPath = /^\/learner-api\/me\/courses\/[\w-]+(?:\/items\/[\w-]+)?\/open$/;

function lessonForm(origin, target, { referrer, postBody }) {
  if (!postBody || destination(origin, referrer?.url) !== 'inside') {
    return false;
  }
  return (
    target?.origin === origin &&
    (target.pathname === '/lti/start' || openPath.test(target.pathname))
  );
}

function restrictLesson(win, child) {
  const page = child.webContents;
  function navigate(event) {
    if (webUrl(event.url)?.protocol !== 'https:') {
      event.preventDefault();
    }
  }
  child.on('page-title-updated', (event) => event.preventDefault());
  page.on('did-navigate', (_event, url) => child.setTitle(webUrl(url)?.host ?? 'Lesson'));
  page.setWindowOpenHandler(() => ({ action: 'deny' }));
  page.on('will-navigate', navigate);
  page.on('will-redirect', (event) => {
    if (event.isMainFrame) {
      navigate(event);
    }
  });
  child.once('closed', () => {
    // Both lesson players read progress on focus.
    if (!win.isDestroyed()) {
      win.focus();
      pageOf(win).focus?.();
    }
  });
}

export function handleNewWindows(win, origin, prompt) {
  const page = pageOf(win);
  page.on('did-create-window', (child) => restrictLesson(win, child));
  page.setWindowOpenHandler((details) => {
    if (destination(origin, page.getURL()) !== 'inside') {
      return { action: 'deny' };
    }
    const { url } = details;
    const target = webUrl(url);
    if (lessonForm(origin, target, details)) {
      if (target.protocol !== 'https:') {
        return { action: 'deny' };
      }
      return lessonWindow(page, target);
    }
    const action = destination(origin, url);
    if (action === 'browser') {
      void prompt(url);
    }
    if (action === 'inside') {
      void page.loadURL(url).catch(() => {});
    }
    return { action: 'deny' };
  });
}

function lessonWindow(page, target) {
  // Let Chromium submit the original form, including its Origin header and cookies.
  return {
    action: 'allow',
    overrideBrowserWindowOptions: {
      title: target.host,
      autoHideMenuBar: process.platform === 'win32',
      show: !process.argv.includes('--hidden'),
      webPreferences: {
        session: page.session,
        nodeIntegration: false,
        contextIsolation: true,
        sandbox: true,
        webviewTag: false,
      },
    },
  };
}
