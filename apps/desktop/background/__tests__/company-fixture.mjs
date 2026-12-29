import { EventEmitter } from 'node:events';
import { runInNewContext } from 'node:vm';
import { watchAccount } from '../account.mjs';
import { Monitor } from '../monitor.mjs';
import { read } from '../reader.mjs';
import { DEFAULTS } from '../../reminders/policy.mjs';

export const home = '65a86b38-2a1a-451d-988b-0ea7431f39e0';
export const other = '92e82ca8-98d9-435e-a496-4d0bd7e45bf0';
export const address = 'https://learn.example/first';
export const options = { ...DEFAULTS, enabled: true, quiet: false };
export const lesson = {
  course: { id: other, title: 'Field notes' },
  enrolmentId: home,
  state: 'in_progress',
  available: true,
  dueAt: new Date(Date.now() + 86400000).toISOString(),
};

function courses(state) {
  return async (url, init = undefined) => {
    if (url === '/account/lms') {
      state.lookups.push(init);
      state.onLookup?.();
      return { ok: !state.offline, text: () => state.memberships };
    }
    state.urls.push(url);
    if (state.refused) {
      return { ok: false, status: 409 };
    }
    state.change();
    return { ok: true, json: () => ({ items: [lesson] }) };
  };
}

export function membership(id, address, name = 'First school') {
  return {
    getAttribute: (key) => (key === 'href' ? '/account/lms/open?id=' + id : null),
    querySelector: (selector) =>
      ({
        '[data-address]': { textContent: address },
        strong: { textContent: name },
      })[selector],
  };
}

class DOMParser {
  parseFromString(rows) {
    return { querySelectorAll: () => rows };
  }
}

export function fixture() {
  const state = {
    page: home,
    cookie: home,
    urls: [],
    notices: [],
    change() {},
    lookups: [],
    memberships: [membership(home, 'learn.example/first')],
  };
  const cookies = Object.assign(new EventEmitter(), {
    get: async () => (state.cookie === undefined ? [] : [{ value: state.cookie }]),
  });
  const fetch = courses(state);
  const page = Object.assign(new EventEmitter(), {
    isDestroyed: () => false,
    isLoadingMainFrame: () => false,
    getURL: () => state.url ?? address,
    getTitle: () => state.title ?? 'Home · First school',
    executeJavaScriptInIsolatedWorld: async (_, [script]) =>
      runInNewContext(script.code, {
        DOMParser,
        location: { origin: 'https://learn.example' },
        localStorage: { getItem: () => state.page },
        AbortSignal: { timeout() {} },
        fetch,
      }),
  });
  const site = {
    data: { address, homeId: home, id: home, alarms: [], options },
    session: { cookies },
    window: { webContents: page, isDestroyed: () => false },
  };
  site.monitor = monitorFor(site, state, fetch);
  watchAccount(site);
  return { state, site, monitor: site.monitor, cookies };
}

function monitorFor(site, state, fetch) {
  return new Monitor(site.data, {
    read: (automatic) => read(site, automatic, (_, url) => fetch(url)),
    power: () => ({}),
    pause: () => 0,
    commit() {},
    close() {},
    show(title) {
      state.notices.push(title);
      return Object.assign(new EventEmitter(), { close() {} });
    },
  });
}
