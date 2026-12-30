import path from 'node:path';
import process from 'node:process';
import { Menu } from 'electron';
import { destination } from '../address.mjs';
import { URL } from 'node:url';
import { fromPage } from './frame.mjs';
import { pageOf } from './page.mjs';
import { navigate, shortcuts, state } from './actions.mjs';
import { today } from '../background/panels.mjs';
import { hasSession } from '../background/account.mjs';
import { reminderCompany } from '../background/reader.mjs';
import { show } from '../quick/desktop.mjs';

const file = path.join(import.meta.dirname, 'bar.html');
const mac = process.platform === 'darwin';

function switcher(win, site, background) {
  const items = background.labels().map(({ address, name }) => ({
    label: (name + ' (' + address + ')').replaceAll('&', '&&'),
    type: /** @type {const} */ ('radio'),
    checked: address === site.data.address,
    click: async () => {
      const target = background.find(address);
      if (target) {
        await background.openHome(target);
      }
    },
  }));
  if (items.length < 2) {
    return;
  }
  Menu.buildFromTemplate(items).popup({ window: win, x: mac ? 80 : 12, y: 44 });
}

const failures = { offline: 'You’re offline', error: 'This page could not be opened' };

export function barState(page, site, background) {
  return {
    ...state(page, site),
    mac,
    multiple: background.addresses().length > 1,
    phase: site.phase,
    company: site.data.name,
    color: site.data.color,
    picture: site.picture,
    ...(failures[site.phase] && {
      message: failures[site.phase],
      name: site.label(),
      reload: false,
    }),
  };
}

export function attachBar(win, site, background) {
  const page = pageOf(win);
  const bar = win.webContents;
  const find = () => show(win);
  shortcuts(win, find, mac);
  const current = () => barState(page, site, background);
  bar.ipc.handle('bar-action', (event, action) => {
    if (!fromPage(event, bar, file) || site.window !== win || page.isDestroyed()) {
      throw new Error('Invalid title bar sender');
    }
    switch (action) {
      case 'state':
        return checkedState(site, current);
      case 'retry':
        site.retry();
        return;
      case 'switch':
        return switcher(win, site, background);
      case 'find':
        return find();
      case 'today':
        return today(site, undefined, win);
      case 'settings':
        background.settings('general', site);
        return;
      default:
        navigate(page, action, current());
    }
  });
  watchBar(win, site, current);
  watchDeadlines(win, site);
  return win.loadFile(file);
}

async function checkedState(site, current) {
  const state = current();
  state.signedIn ||= !site.data.signedOut && (await hasSession(site));
  if (state.due) {
    const company = await reminderCompany(site).catch(() => undefined);
    state.due = company?.id === site.data.id && Boolean(site.data.id);
  }
  return state;
}

function watchBar(win, site, current) {
  const page = pageOf(win);
  const bar = win.webContents;
  let revision = 0;
  const live = () => !bar.isDestroyed() && !page.isDestroyed() && bar.getURL();
  const update = async () => {
    const pending = ++revision;
    if (!live()) {
      return;
    }
    const state = await checkedState(site, current);
    if (pending === revision && live()) {
      bar.send('bar-state', state);
    }
  };
  for (const name of [
    'did-start-loading',
    'did-stop-loading',
    'did-navigate',
    'did-navigate-in-page',
    'page-title-updated',
  ]) {
    page.on(name, update);
  }
  site.refreshBar = update;
  win.once('closed', () => {
    site.refreshBar = undefined;
  });
}

function watchDeadlines(win, site) {
  const page = pageOf(win);
  const { origin } = new URL(site.data.address);
  // A visible learner page needs a current dot even without background reminders.
  const refresh = () => {
    if (!win.isVisible() || destination(origin, page.getURL()) !== 'inside') {
      return;
    }
    if (site.data.id && !site.data.signedOut && !site.data.options?.enabled) {
      void site.monitor.refresh().catch(() => {});
    }
  };
  win.once('show', refresh);
  page.on('did-finish-load', refresh);
}
