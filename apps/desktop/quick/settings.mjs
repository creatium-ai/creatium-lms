import path from 'node:path';
import process from 'node:process';
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { app, globalShortcut } from 'electron';
import { localWindow, reveal } from '../windows.mjs';
import { DEFAULT, Shortcut, valid } from './shortcut.mjs';

let settings, shortcut;
let preferred = DEFAULT;
let issue = '';
export const file = (name) => path.join(import.meta.dirname, name);

export function local(win, name, handlers) {
  const page = win.webContents;
  const url = pathToFileURL(file(name + '.html')).href;
  win.setMenuBarVisibility(false);
  for (const [channel, handler] of Object.entries(handlers)) {
    page.ipc.handle(channel, (event, ...args) => {
      if (
        event.sender !== page ||
        event.senderFrame !== page.mainFrame ||
        event.senderFrame.url !== url
      ) {
        return;
      }
      return handler(...args);
    });
  }
  return win.loadFile(file(name + '.html'));
}

export function configure() {
  if (settings) {
    return reveal(settings);
  }
  settings = localWindow('Shortcut settings', file('settings.cjs'), {
    width: 480,
    height: 362,
    minWidth: 320,
    minHeight: 300,
  });
  settings.once('closed', () => {
    settings = undefined;
  });
  void local(settings, 'settings', {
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
  });
}

export function bindShortcut(show) {
  const config = path.join(app.getPath('userData'), 'shortcut.json');
  shortcut = new Shortcut(globalShortcut, show, (key) =>
    writeFileSync(config, JSON.stringify(key)),
  );

  try {
    const saved = JSON.parse(readFileSync(config, 'utf8'));
    if (saved === null || valid(saved)) {
      preferred = saved;
    }
  } catch {
    /* First start. */
  }

  issue = shortcut.set(preferred, false);
  if (issue) {
    configure();
  }
  app.on('before-quit', () => shortcut.set(null, false));
}
