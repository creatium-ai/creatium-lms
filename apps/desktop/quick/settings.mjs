import path from 'node:path';
import process from 'node:process';
import { fromPage } from '../chrome/frame.mjs';
import { app, globalShortcut } from 'electron';

import { DEFAULT, openShortcut, Shortcut } from './shortcut.mjs';

let shortcut;
let preferred = DEFAULT;
let issue = '';
export const file = (name) => path.join(import.meta.dirname, name);

export function local(win, name, handlers) {
  const page = win.webContents;
  const html = file(name + '.html');
  win.setMenuBarVisibility(false);
  for (const [channel, handler] of Object.entries(handlers)) {
    page.ipc.handle(channel, (event, ...args) => {
      if (!fromPage(event, page, html)) {
        return;
      }
      return handler(...args);
    });
  }
  return win.loadFile(file(name + '.html'));
}

export function shortcutSettings() {
  return {
    shortcut: () => ({ key: preferred, issue, mac: process.platform === 'darwin' }),
    bind: (key) => {
      if (!shortcut) {
        return 'Shortcut changes are unavailable in this session.';
      }
      const message = shortcut.set(key);
      if (!message) {
        preferred = key;
        issue = '';
      }
      return message;
    },
  };
}

export function bindShortcut(show, configure) {
  const config = openShortcut(path.join(app.getPath('userData'), 'shortcut.json'));
  shortcut = new Shortcut(globalShortcut, show, config.save);
  preferred = config.data;

  issue = shortcut.set(preferred, false);
  if (issue) {
    configure();
  }
  app.on('will-quit', () => shortcut.set(null, false));
}
