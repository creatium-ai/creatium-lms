/* global Response, URL */
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import test from 'node:test';
import { newSite } from '../store.mjs';
import { readFileSync } from 'node:fs';
import { app, nativeImage } from './electron.mjs';
import {
  address,
  applyBrand,
  barState,
  fixture,
  loadSite,
  refreshBrand,
} from './desktop-fixture.mjs';
import { watchName } from '../../site-name.mjs';
import { firstLoad } from '../../chrome/start.mjs';
import { viewActions } from '../../chrome/actions.mjs';

test('a website switch controls the bar and window title across public look refreshes', async () => {
  const data = newSite('https://learn.example/first');
  let pageTitle = 'Home · First school';
  const page = Object.assign(new EventEmitter(), {
    getURL: () => 'https://learn.example/learner',
    getTitle: () => pageTitle,
    navigationHistory: { canGoBack: () => false, canGoForward: () => false },
    isLoadingMainFrame: () => false,
  });
  let title;
  const win = {
    webContents: page,
    isDestroyed: () => false,
    setTitle: (value) => (title = value),
    setIcon() {},
  };
  const site = { data, window: win, file: 'unused', label: () => data.name };
  const bg = { store: { remember() {} }, changed: () => applyBrand(site), addresses: () => [] };
  const refresh = () => refreshBrand(site, bg, async () => Response.json({ name: 'First school' }));
  await refresh();
  watchName(win, data, bg.changed);
  const bar = () => barState(page, site, bg).name;
  assert.equal(bar(), 'First school');
  pageTitle = 'Courses · Second school';
  page.emit('page-title-updated');
  assert.equal(bar(), 'Second school');
  await refresh();
  applyBrand(site);
  assert.equal(bar(), 'Second school');
  assert.equal(title, 'Second school · learn.example');
  assert.equal(data.name, 'First school');
  pageTitle = 'Courses';
  page.emit('did-finish-load');
  assert.equal(bar(), 'learn.example');
  assert.equal(title, 'learn.example');
});

async function retryFromMenu(win, site, calls) {
  const reload = viewActions()[0];
  assert.equal(reload.accelerator, 'CmdOrCtrl+R');
  reload.click(null, win);
  reload.click(null, win);
  assert.equal(await site.opening, true);
  assert.equal(calls(), 2);
  reload.click(null, win);
  assert.equal(calls(), 3);
}

test('HTTP errors offer a retry while a lost connection stays offline', async () => {
  for (const status of [400, 404, 500, 503, 0]) {
    const page = Object.assign(new EventEmitter(), {
      session: { webRequest: { onBeforeRequest() {} } },
      setWindowOpenHandler() {},
      getURL: () => address,
      navigationHistory: { canGoBack: () => false, canGoForward: () => false },
      isLoadingMainFrame: () => false,
      getTitle: () => '',
    });
    let calls = 0;
    const win = {
      webContents: page,
      isDestroyed: () => false,
      isFocused: () => false,
      setTitle() {},
      async loadURL(url) {
        calls++;
        if (!status && calls === 1) {
          throw new Error('No connection');
        }
        page.emit('did-navigate', {}, url, calls === 1 ? status : 200);
      },
    };
    const site = { window: win, data: { address }, label: () => 'School', refreshBar() {} };
    assert.equal(await firstLoad(site, loadSite, () => {}), false);
    const state = barState(page, site, { addresses: () => [address] });
    assert.equal(state.phase, status ? 'error' : 'offline');
    assert.equal(state.message, status ? 'This page could not be opened' : 'You’re offline');

    assert.equal(state.reload, false);
    Object.assign(page, { reload: () => calls++ });
    await retryFromMenu(win, site, () => calls);
    page.emit('destroyed');
  }
});

test('initial loading accepts only an authorized hosted redirect', async () => {
  const hosted = 'https://accounts.example/login';
  for (const authorized of [true, false]) {
    let request;
    const page = Object.assign(new EventEmitter(), {
      session: { webRequest: { onBeforeRequest: (_filter, handler) => (request = handler) } },
      setWindowOpenHandler() {},
      getURL: () => hosted,
    });
    const win = {
      webContents: page,
      isDestroyed: () => false,
      setTitle() {},
      async loadURL() {
        if (authorized) {
          request({ url: 'https://learn.example/auth/sign-in', method: 'GET' }, () => {});
          page.emit('will-redirect', { url: hosted, isMainFrame: true });
        }
        page.emit('did-navigate', {}, hosted, 200);
      },
    };
    try {
      assert.equal(await loadSite(win, address), authorized ? 'ready' : 'offline');
    } finally {
      page.emit('destroyed');
    }
  }
});

function iconFixture(t) {
  const { file } = fixture(t);
  const png = readFileSync(new URL('../../background/book-dark.png', import.meta.url));
  const image = {
    isEmpty: () => false,
    toPNG: () => png,
    toDataURL: () => 'data:image/png;base64,' + png.toString('base64'),
  };
  Object.assign(app, { getPath: () => file + '.icons' });
  Object.assign(nativeImage, { createFromBuffer: () => image });
  const data = newSite('https://learn.example/acme');
  const win = {
    webContents: { getURL: () => data.address, getTitle: () => 'Home' },
    isDestroyed: () => false,
    setTitle() {},
    setIcon() {},
  };
  const site = { data, window: win };
  const background = { store: { remember() {} }, changed: () => applyBrand(site) };
  return { site, data, window: win, background, image, png };
}

test('the public icon refreshes by version, survives offline restarts and clears on removal', async (t) => {
  const { site, data, window: win, background, image, png } = iconFixture(t);
  const base = '/learner-api/companies/acme/icon?v=';
  let icon = base + data.partition;
  const fetcher = async (url) =>
    url.endsWith('/look')
      ? Response.json({ name: 'Acme', icon })
      : new Response(png, { headers: { 'Content-Type': 'image/png' } });
  let decoded = 0;
  const convert = async () => {
    decoded++;
    return png;
  };
  applyBrand(site);
  await refreshBrand(site, background, fetcher, convert);
  assert.equal(data.name, 'Acme');
  assert.equal(site.picture, image.toDataURL());
  await refreshBrand(site, background, fetcher, convert);
  assert.equal(decoded, 1);
  icon = base + newSite(address).partition;
  await refreshBrand(site, background, fetcher, convert);
  assert.equal(decoded, 2);
  for (const publicName of [true, false]) {
    const restored = { data: { ...data, publicName }, window: win };
    applyBrand(restored);
    assert.equal(restored.picture, publicName ? image.toDataURL() : undefined);
  }
  await refreshBrand(site, background, () => Promise.reject(new Error('offline')), convert);
  assert.equal(site.picture, image.toDataURL());
  icon = null;
  await refreshBrand(site, background, fetcher, convert);
  assert.equal(site.picture, undefined);
});
