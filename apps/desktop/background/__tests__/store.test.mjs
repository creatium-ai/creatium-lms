import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import test from 'node:test';
import { DEFAULTS } from '../../reminders/policy.mjs';
import { countOverdue } from '../overdue.mjs';
import { collect, signOut, updateCourses } from '../planner.mjs';
import { newSite, openStore } from '../store.mjs';
import { address, id, now, row, alarm, held, fixture } from './store-fixture.mjs';

test('saved names stay with their addresses and partitions after a restart', (t) => {
  const { file, backups } = fixture(t);
  const store = openStore(file);
  const first = { ...newSite(address), name: 'Art school' };
  const second = { ...newSite('https://music.example/'), name: 'Music school' };
  store.data.sites.push(first, second);
  store.commit();
  assert.deepEqual(openStore(file).data.sites, [first, second]);
  assert.deepEqual(backups(), []);
});

test('restores the address without an invalid saved name', (t) => {
  const { file } = fixture(t);
  const site = newSite(address);
  for (const name of ['A\u202eB', '<b>School</b>', 123]) {
    writeFileSync(file, JSON.stringify({ sites: [{ ...site, name }] }));
    assert.deepEqual(openStore(file).data.sites, [site]);
  }
});

test('the saved home keeps its company when the reminder account changes', (t) => {
  const { file } = fixture(t);
  const site = { ...newSite(address), id };
  signOut(site);
  assert.equal(site.id, undefined);
  site.id = '92e82ca8-98d9-435e-a496-4d0bd7e45bf0';
  signOut(site);
  writeFileSync(file, JSON.stringify({ version: 1, sites: [site] }));
  assert.equal(openStore(file).data.sites[0].homeId, id);
});

test('a signed-out address opens repeatedly without a recovery copy', (t) => {
  const { file, backups } = fixture(t);
  const store = openStore(file);
  const site = { ...newSite(address), id };
  store.data.sites.push(site);
  signOut(site);
  store.commit();
  const original = readFileSync(file, 'utf8');
  for (let start = 0; start < 2; start++) {
    const reopened = openStore(file);
    assert.equal(reopened.recovered, false);
    reopened.commit();
  }
  assert.equal(readFileSync(file, 'utf8'), original);
  assert.deepEqual(backups(), []);
});

test('an empty pause keeps preferences without course history or personal times', (t) => {
  const { file, backups } = fixture(t);
  const store = openStore(file);
  const options = { ...DEFAULTS, enabled: true, upcoming: false };
  const site = {
    ...newSite(address),
    id,
    options,
    rows: [],
    alarms: [alarm],
    seen: [id + '/assigned'],
    held: [held],
  };
  store.data.sites.push(site);
  signOut(site, true);
  store.commit();
  const [restored] = openStore(file).data.sites;
  assert.deepEqual(backups(), []);
  assert.deepEqual(restored.paused, { id, rows: [] });
  assert.deepEqual(restored.alarms, []);
  assert.deepEqual(restored.seen, []);
  assert.deepEqual(restored.held, []);
  restored.id = id;
  updateCourses(restored, [row], now);
  assert.deepEqual(restored.options, options);
  assert.deepEqual(restored.alarms, []);
});

test('paused reminders survive restart without showing courses before verification', (t) => {
  const { file, backups } = fixture(t);
  const store = openStore(file);
  const site = { ...newSite(address), id, rows: [row], alarms: [alarm], options: DEFAULTS };
  store.data.sites.push(site);
  signOut(site, true);
  store.commit();
  const [restored] = openStore(file).data.sites;
  assert.deepEqual(backups(), []);
  assert.equal(countOverdue([restored], now), 0);
  restored.id = id;
  updateCourses(restored, [row], now);
  assert.deepEqual(restored.alarms, [alarm]);
  assert.equal(countOverdue([restored], now), 1);
});

test('a personal reminder delivered at one address stays delivered after restart', (t) => {
  const { file } = fixture(t);
  const store = openStore(file);
  const { sites } = store.data;
  for (const path of ['/learner', '/courses']) {
    sites.push({
      ...newSite(address + path),
      id,
      rows: [row],
      alarms: [alarm],
      options: { ...DEFAULTS, quiet: false },
    });
  }
  assert.ok(collect(sites[0], alarm.at, 0, true, sites));
  store.commit();
  const restored = openStore(file).data.sites;
  assert.equal(collect(restored[1], alarm.at, 0, true, restored), undefined);
  assert.deepEqual(restored[1].alarms, []);
});

test('a complete saved profile stays byte for byte unchanged on open and idle commit', (t) => {
  const { file, backups } = fixture(t);
  const site = {
    ...newSite(address),
    id,
    options: { ...DEFAULTS, enabled: true },
    signedOut: false,
    signInNeeded: false,
    failures: 0,
    next: now,
    checked: now,
    since: now,
    rows: [row],
    devices: { camera: true, microphone: false },
    alarms: [alarm],
    held: [held],
    seen: [id + '/assigned'],
  };
  const data = { version: 1, sites: [site], active: address, pause: 0, explained: true };
  const original = JSON.stringify(data, null, 2);
  writeFileSync(file, original);
  const store = openStore(file);
  assert.deepEqual(store.data, data);
  store.commit();
  assert.equal(readFileSync(file, 'utf8'), original);
  assert.deepEqual(backups(), []);
});

test('an unreadable file is left alone even if it becomes readable later', (t) => {
  const { file } = fixture(t);
  mkdirSync(file);
  const store = openStore(file);
  assert.equal(store.readOnly, true);
  assert.equal(store.backup, undefined);
  assert.deepEqual(store.data.sites, []);
  rmSync(file, { recursive: true });
  const original = JSON.stringify({ sites: [newSite(address)] });
  writeFileSync(file, original);
  store.data.pause = now;
  assert.throws(store.commit);
  assert.equal(readFileSync(file, 'utf8'), original);
});
