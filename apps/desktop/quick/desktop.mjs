import { pageOf, navigateTo } from '../chrome/page.mjs';
import { homeUrl } from '../background/company.mjs';
import { pageLabel } from '../site-name.mjs';
import { lockPage } from '../chrome/frame.mjs';
import { search, watchQuickWindows } from './windows.mjs';
import process from 'node:process';
import { URL } from 'node:url';
import { app, screen } from 'electron';
import { createWindow, isQuitting, reveal } from '../windows.mjs';
import { Latest } from './shortcut.mjs';
import { bindShortcut, file, local } from './settings.mjs';

const sites = new Set();
const latest = new Latest();
let panel, active, selected, background;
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
  if (!site?.win || site.win.isDestroyed()) {
    return background.openHome(site?.saved);
  }
  reveal(site.win);
  void navigateTo(site.win, homeUrl(site.saved.data)).catch(() => {});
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
  const { win, origin, saved } = selected;
  if (!win) {
    dismiss();
    return background.openHome(saved);
  }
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
  void navigateTo(win, origin + route).catch(() => {});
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
    backgroundColor: '#fdfbf7',
  });
  panel = win;
  win.on('close', (event) => {
    if (!isQuitting()) {
      event.preventDefault();
      dismiss();
    }
  });
  lockPage(win.webContents);
  win.on('blur', dismiss);
  win.once('closed', () => {
    panel = undefined;
    dismiss();
  });
  pageOf(win).on('render-process-gone', () => win.destroy());
  pageOf(win).on('did-finish-load', () => {
    if (requested) {
      reset();
    }
  });
  void local(win, 'quick', { find, visit, dismiss, signIn });
}

function reset() {
  panel.webContents.send('reset', pageLabel(selected) || app.name);
}

export function show(owner = undefined) {
  requested = true;
  if (!panel) {
    prepare();
  }
  selected = [...sites].find(({ win }) => win === owner) ??
    active ?? { saved: background.active() };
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

export function dismissQuick(target) {
  if (target && (selected?.win ?? selected?.saved) === target) {
    dismiss();
  }
}

export function attachQuick(win, saved) {
  const { origin } = new URL(saved.data.address);
  const site = { win, origin, saved };
  sites.add(site);
  active = site;
  win.on('focus', () => {
    active = site;
  });
  pageOf(win).on('page-title-updated', () => dismissQuick(win));
  const cookies = pageOf(win).session.cookies;
  function changed(_event, cookie, cause, removed) {
    if (
      cookie.name === 'lms_company' ||
      (removed && cookie.name === 'lms_refresh_token' && cause !== 'overwrite')
    ) {
      dismissQuick(win);
    }
  }
  cookies.on('changed', changed);
  pageOf(win).on('did-start-navigation', (event) => {
    if (event.isMainFrame) {
      dismissQuick(win);
    }
  });
  win.once('closed', () => {
    dismissQuick(win);
    cookies.off('changed', changed);
    sites.delete(site);
    if (active === site) {
      active = [...sites].at(-1);
    }
  });
}

export const quickMenu = [
  { id: 'quick-open', label: 'Quick open', click: () => show() },
  {
    id: 'shortcut-settings',
    label: 'Shortcut settings…',
    click: () => background.settings('shortcut'),
  },
];

export function registerQuick(appBackground) {
  background = appBackground;
  if (process.argv.includes('--hidden')) {
    return;
  }
  bindShortcut(show, () => background.settings('shortcut'));
  watchQuickWindows(() => panel);
}
