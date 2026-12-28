import { EventEmitter } from 'node:events';
import path from 'node:path';
import process from 'node:process';
import { app, Notification } from 'electron';
import { localAction, panel } from './panels.mjs';
import { place } from './tray.mjs';

const file = path.join(import.meta.dirname, 'notice');

localAction('notice-text', file + '.html', ({ title, body }) => ({ title, body, name: app.name }));
localAction('notice-open', file + '.html', (host) => {
  host.toast.close();
  void host.click();
});

// Uninstalled Windows builds have no Start menu shortcut for native toast activation.
function fallback(title, body, click) {
  const host = { title, body, click };
  const win = panel(host, 'toast', app.name, file, {
    width: 364,
    height: 126,
    minHeight: 126,
    frame: false,
    resizable: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    inactive: true,
  });
  place(win);
  const events = Object.assign(new EventEmitter(), { close: () => win.destroy() });
  win.once('closed', () => events.emit('close'));
  return events;
}

export function notify(title, body, click) {
  if (process.argv.includes('--hidden')) {
    return Object.assign(new EventEmitter(), { close() {} });
  }
  if (!Notification.isSupported() || (process.platform === 'win32' && !app.isPackaged)) {
    return fallback(title, body, click);
  }
  const notice = new Notification({ title, body });
  notice.once('click', click);
  notice.show();
  return notice;
}
