import assert from 'node:assert/strict';
import test from 'node:test';
import { readdirSync, writeFileSync } from 'node:fs';
import { EventEmitter } from 'node:events';
import { join } from 'node:path';
import { publicLook } from '../../look.mjs';
import { confirmedHome, homeUrl } from '../company.mjs';
import { fixture, home, membership, other } from './company-fixture.mjs';
import { fixture as desktop, subscription } from './desktop-fixture.mjs';
import { newSite } from '../store.mjs';
import { restore } from '../restore.mjs';

const origin = 'https://learn.example';

test('membership matches mixed-case company addresses', async () => {
  const { site, state } = fixture();
  const data = { address: origin + '/FiRst/' };
  state.memberships = [membership(home, 'Learn.Example/FIRST')];
  assert.deepEqual(await confirmedHome(site.window.webContents, data, home), {
    name: 'First school',
  });
  state.memberships.push(membership(other, 'learn.example/first'));
  assert.equal(await confirmedHome(site.window.webContents, data, home), undefined);
});

function routes(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const { name } = entry;
    if (!entry.isDirectory() || name.startsWith('_') || name.startsWith('[')) {
      return [];
    }
    return name.startsWith('(') ? routes(join(dir, name)) : [name];
  });
}

test('shared homes select the saved company and skip company branding and address lookup', async () => {
  const web = join(import.meta.dirname, '../../../web');
  const paths = [
    ...routes(join(web, 'app')),
    ...routes(join(web, 'pages')),
    ...readdirSync(join(web, 'public')),
  ];
  for (const path of [...paths, 'courses/first', '%63ourses/', '']) {
    const data = { address: origin + '/' + path };
    assert.equal(homeUrl({ ...data, homeId: home }), origin + '/account/lms/open?id=' + home, path);
    assert.ok(await confirmedHome(undefined, data, home), path);
    assert.equal(await publicLook(data.address, assert.fail), undefined);
  }
  for (const path of ['/courses-west', '/first/courses']) {
    const data = { address: origin + path, homeId: home };
    assert.equal(homeUrl(data), data.address);
  }
});

test('an older company profile checks the exact membership before reading courses', async () => {
  const { site, state, monitor } = fixture();
  delete site.data.homeId;
  const win = site.window;
  delete site.window;
  assert.equal(await monitor.refresh(true), null);
  site.window = win;
  state.memberships = [membership(other, 'learn.example/first')];
  assert.equal(await monitor.list(), null);
  assert.deepEqual(state.urls, []);
  assert.deepEqual(state.notices, []);
  assert.equal(site.data.name, undefined);
  state.memberships = [membership(home, 'learn.example/first')];
  assert.equal((await monitor.refresh(true)).id, home);
  assert.equal(site.data.homeId, home);
  assert.equal(site.data.name, 'First school');
  assert.equal((await monitor.refresh(true)).id, home);
  assert.equal(state.lookups.length, 2);
});

test('restoring an older signed-out profile cannot establish its company', () => {
  const site = { ...newSite(origin + '/first'), id: other, signedOut: true };
  assert.equal(restore({ sites: [site] }).sites[0].homeId, undefined);
});

test('company settings survive an upgrade and restart', async (t) => {
  const { file, start, saved: settings } = desktop(t);
  for (const id of [home, other]) {
    const { site, state } = fixture();
    const data = {
      ...newSite(site.data.address),
      options: site.data.options,
      name: 'Old school',
      homeId: id,
      id,
    };
    writeFileSync(file, JSON.stringify({ sites: [data], pause: 42 }));
    const bg = start();
    const saved = bg.active();
    assert.equal(bg.store.backup, undefined);
    assert.equal(bg.data.pause, 42);
    assert.equal(saved.data.partition, data.partition);
    assert.equal(saved.data.id, undefined);
    assert.equal(saved.data.name, undefined);
    assert.equal(saved.data.paused.id, id);
    saved.monitor.reset(false, true);
    assert.equal(saved.data.homeId, undefined);
    saved.data.signedOut = false;
    Object.assign(saved, { window: site.window, session: site.session });
    saved.monitor.actions.power = () => ({});
    saved.monitor.actions.show = () => new EventEmitter();
    assert.equal((await saved.monitor.refresh()).id, home);
    assert.equal(state.lookups.length, 1);
    assert.equal(saved.data.options.enabled, id === home);
    assert.equal(settings().version, 1);
    assert.equal(start().active().data.homeId, home);
  }
});

test('Calendar checks an older profile against My LMSs before using its name or link', async () => {
  const { site, state } = fixture();
  delete site.data.homeId;
  site.data.name = 'Other school';
  Object.assign(site.window.webContents, { session: site.session });
  site.window = Object.assign(new EventEmitter(), site.window);
  const settings = new EventEmitter();
  state.memberships = [];
  const calendar = subscription(settings, site);
  assert.equal(await calendar.ready, undefined);
  assert.equal(await calendar.link.act('read'), 'window');
  calendar.dispose();
  state.memberships = [membership(home, 'learn.example/first')];
  state.onLookup = () => (state.page = other);
  assert.equal(await subscription(settings, site).ready, undefined);
  state.onLookup = undefined;
  state.page = home;
  assert.equal(await subscription(settings, site).ready, 'First school');
  assert.equal(state.lookups.length, 3);
});
