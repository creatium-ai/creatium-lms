import { EventEmitter } from 'node:events';
import path from 'node:path';
import process from 'node:process';
import { app } from 'electron';
import { localAction, panel } from './panels.mjs';
import { popover, position } from './popover.mjs';

const file = path.join(import.meta.dirname, 'notice');
const html = file + '.html';
localAction('notice-text', html, ({ title, body, later, action, name, picture }) => ({
  title,
  body,
  name: name ?? app.name,
  picture,
  later: Boolean(later),
  action,
}));
localAction('notice-size', html, (host, height) => position(host.toast, host, height));
localAction('notice-open', html, (host, later) => {
  const run = later === true ? host.later : host.click;
  if (run) {
    host.toast.close();
    void run();
  }
});

export function notify(title, body, click, options = {}) {
  if (process.argv.includes('--hidden')) {
    return Object.assign(new EventEmitter(), { close() {} });
  }
  const host = { title, body, click, name: app.name, action: 'Open', ...options };
  const win = panel(host, 'toast', host.name ?? app.name, file, {
    ...popover(),
    alwaysOnTop: true,
    inactive: true,
  });
  position(win, host, 118);
  const events = Object.assign(new EventEmitter(), { close: () => win.destroy() });
  win.once('closed', () => events.emit('close'));
  return events;
}

export function stillRunning(open, site) {
  const icon = process.platform === 'darwin' ? 'menu bar' : 'tray';
  return notify(
    (site?.label() ?? app.name) + ' is still running',
    'Use the ' + icon + ' icon to open it or quit.',
    open,
    { name: site?.label(), picture: site?.picture },
  );
}
