import process from 'node:process';
import { URL } from 'node:url';
import { app, BrowserWindow, screen } from 'electron';
import { createWindow, reveal } from '../windows.mjs';
import { Latest } from './shortcut.mjs';
import { search } from './search.mjs';
import { bindShortcut, configure, file, local } from './settings.mjs';

const sites = new Set();
const latest = new Latest();
let panel, active, selected, choose;
let quitting = false;
let requested = false;

function dismiss() {
  requested = false;

  latest.clear();
  selected = undefined;
  if (panel && !panel.isDestroyed()) {
    panel.hide();
    panel.webContents.send('reset', null);
  }
}

function signIn() {
  const site = selected;
  dismiss();
  if (!site || site.win.isDestroyed()) {
    return choose();
  }
  reveal(site.win);
  void site.win.loadURL(site.origin + '/auth/sign-in').catch(() => {});
}

function resultAt(index) {
  return Number.isInteger(index) && latest.answer?.rows?.[index];
}

async function visit(index) {
  const answer = latest.answer;
  const hit = resultAt(index);
  if (!hit || !selected) {
    return;
  }
  const { win, origin } = selected;
  const access = await search(selected, '', { ...hit, id: answer.id });
  if (answer !== latest.answer) {
    return;
  }
  if (!access?.rows) {
    return access?.offline ? 'offline' : 'refresh';
  }
  const route = '/courses/' + hit.courseId + (hit.itemId ? '/items/' + hit.itemId : '');
  dismiss();
  reveal(win);
  void win.loadURL(origin + route).catch(() => {});
}

async function find(value) {
  if (typeof value !== 'string' || value.length > 100) {
    return;
  }
  const answer = await latest.run(() => search(selected, value.trim()));
  if (!answer || answer.offline) {
    return answer;
  }
  return {
    rows: answer.rows.map(({ title, kind, course, cover }) => ({ title, kind, course, cover })),
  };
}

function prepare() {
  const win = createWindow('Quick open', file('quick.cjs'), {
    width: 650,
    height: 360,
    minWidth: 300,
    minHeight: 205,
    frame: false,
    skipTaskbar: true,
    resizable: false,
    alwaysOnTop: true,
    backgroundColor: '#ffffff',
  });
  panel = win;
  win.on('close', (event) => {
    if (!quitting) {
      event.preventDefault();
      dismiss();
    }
  });
  win.webContents.on('will-navigate', (event) => event.preventDefault());
  win.webContents.on('will-redirect', (event) => event.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.on('blur', dismiss);
  win.once('closed', () => {
    panel = undefined;
    dismiss();
  });
  win.webContents.on('render-process-gone', () => win.destroy());
  win.webContents.on('did-finish-load', () => {
    if (requested) {
      reset();
    }
  });
  void local(win, 'quick', { find, visit, dismiss, signIn });
}

function reset() {
  const title = selected?.win.webContents.getTitle() ?? '';
  const name = title.includes(' · ') ? title.split(' · ').at(-1).slice(0, 80) : selected?.label;
  panel.webContents.send('reset', name || app.name);
}

function show() {
  requested = true;
  if (!panel) {
    prepare();
  }
  selected = active;
  latest.clear();
  const { workArea: area } = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const width = Math.min(650, area.width - 16);
  const height = Math.min(360, area.height - 16);
  panel.setBounds({
    width,
    height,
    x: Math.round(area.x + (area.width - width) / 2),
    y: Math.round(area.y + (area.height - height) / 2),
  });
  if (!panel.webContents.isLoadingMainFrame()) {
    reset();
  }
  reveal(panel);
}

export function attachQuick(win, address) {
  const { origin, host, pathname } = new URL(address);
  const site = { win, origin, label: host + (pathname === '/' ? '' : pathname) };
  sites.add(site);
  active = site;
  win.on('focus', () => {
    active = site;
  });
  const clear = () => {
    if (selected === site) {
      dismiss();
    }
  };
  const cookies = win.webContents.session.cookies;
  function changed(_event, cookie, cause, removed) {
    if (
      removed &&
      (cookie.name === 'lms_company' ||
        (cookie.name === 'lms_refresh_token' && cause !== 'overwrite'))
    ) {
      clear();
    }
  }
  cookies.on('changed', changed);
  win.webContents.on('did-start-navigation', (event) => {
    if (event.isMainFrame) {
      clear();
    }
  });
  win.once('closed', () => {
    clear();
    cookies.off('changed', changed);
    sites.delete(site);
    if (active === site) {
      active = [...sites].at(-1);
    }
  });
}

export const quickMenu = [
  { id: 'quick-open', label: 'Quick open', click: show },
  { id: 'shortcut-settings', label: 'Shortcut settings…', click: configure },
];

function closeIfAlone() {
  if (
    panel &&
    !panel.isDestroyed() &&
    BrowserWindow.getAllWindows().every((win) => win === panel)
  ) {
    panel.destroy();
  }
}

export function registerQuick(selectSite, chooser) {
  choose = selectSite;
  app.on('before-quit', () => {
    quitting = true;
  });
  if (process.argv.includes('--hidden')) {
    return;
  }
  // Tray and deep-link starts do not create a launcher.
  bindShortcut(show);
  chooser?.once('ready-to-show', () => {
    if (!panel) {
      prepare();
    }
  });
  app.on('browser-window-created', (_event, win) => {
    if (win !== panel) {
      win.once('closed', closeIfAlone);
    }
  });
  chooser?.once('closed', closeIfAlone);
}
