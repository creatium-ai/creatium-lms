import process from 'node:process';
import { destination, webUrl } from './address.mjs';

const openPath = /^\/learner-api\/me\/courses\/[\w-]+(?:\/items\/[\w-]+)?\/open$/;

function lessonForm(origin, { url, referrer, postBody }) {
  if (!postBody || destination(origin, referrer?.url) !== 'inside') {
    return false;
  }
  const target = webUrl(url);
  return (
    target?.origin === origin &&
    (target.pathname === '/lti/start' || openPath.test(target.pathname))
  );
}

function restrictLesson(win, child, origin) {
  const page = child.webContents;
  let tool;
  function navigate(event) {
    const target = webUrl(event.url);
    if (target?.origin === origin) {
      return;
    }
    if (target?.protocol !== 'https:' || (tool && target.origin !== tool)) {
      event.preventDefault();
      return;
    }
    tool = target.origin;
  }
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
    }
  });
}

export function handleNewWindows(win, origin, prompt) {
  const page = win.webContents;
  page.on('did-create-window', (child) => restrictLesson(win, child, origin));
  page.setWindowOpenHandler((details) => {
    if (destination(origin, page.getURL()) !== 'inside') {
      return { action: 'deny' };
    }
    const { url } = details;
    if (lessonForm(origin, details)) {
      // Let Chromium submit the original form, including its Origin header and cookies.
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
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
