import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { DEFAULTS } from '../../reminders/policy.mjs';
import { countOverdue } from '../overdue.mjs';
import { collect, signOut, snapshot, updateCourses } from '../planner.mjs';
import { newSite, openStore } from '../store.mjs';

const address = 'https://learn.example/one';
const id = '65a86b38-2a1a-451d-988b-0ea7431f39e0';
const now = Date.now();
const dueAt = new Date(now).toISOString();
const [row] = snapshot(
  [{ enrolmentId: id, course: { id }, state: 'in_progress', available: true, dueAt }],
  now,
);
const alarm = { key: id, at: now + 60000 };
const held = id + '/overdue/' + dueAt;

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'lms-store-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, 'background.json');
  const backups = () =>
    readdirSync(dir)
      .filter((name) => name !== 'background.json')
      .map((name) => readFileSync(join(dir, name), 'utf8'));
  return { file, backups };
}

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
  writeFileSync(file, JSON.stringify({ sites: [site] }));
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

test('each damaged file is kept intact and the next start reads the repaired settings', (t) => {
  const { file, backups } = fixture(t);
  const originals = ['', '{"sites":[', 'null', '[]', '{"sites":true}', '{"sites":[null,3]}'];
  assert.equal(openStore(file).recovered, false);
  for (const text of originals) {
    writeFileSync(file, text);
    const store = openStore(file);
    assert.deepEqual(store.data, { sites: [] });
    assert.equal(store.recovered, true);
    assert.equal(readFileSync(store.backup, 'utf8'), text);
    const next = openStore(file);
    assert.equal(next.recovered, false);
    assert.equal(next.backup, undefined);
    assert.deepEqual(next.data, store.data);
  }
  assert.deepEqual(backups().sort(), originals.sort());
});

test('only the first valid address and partition pair is used once', (t) => {
  const { file, backups } = fixture(t);
  const first = { ...newSite(address), partition: id };
  const other = newSite('https://learn.example/two');
  const sites = [
    { ...first, address: null },
    { ...first, partition: 'bad' },
    first,
    { ...other, partition: id },
    { ...other, partition: id.toUpperCase() },
    { ...first, partition: other.partition },
    other,
  ];
  const text = JSON.stringify({ sites, active: other.address, pause: now });
  writeFileSync(file, text);
  const expected = { sites: [first, other], active: other.address, pause: now };
  assert.deepEqual(openStore(file).data, expected);
  assert.deepEqual(openStore(file).data, expected);
  assert.deepEqual(backups(), [text]);
});

test('valid reminders and device choices survive invalid fields on the same site', (t) => {
  const { file, backups } = fixture(t);
  const site = {
    ...newSite(address),
    id,
    devices: { microphone: false },
    alarms: [alarm],
    rows: [row],
    seen: [id + '/assigned'],
    held: [held],
    next: now,
    retryAt: now + 60000,
  };
  const damaged = {
    ...site,
    devices: { microphone: false, camera: 'true', other: true },
    alarms: [null, alarm, { key: id, at: -1 }, { key: 'bad', at: now }],
    rows: [
      null,
      { ...row, course: { id: false } },
      { ...row, endsAt: { toString: 0 } },
      { ...row, dueAt: 'invalid' },
      { ...row, enrolledAt: [] },
      { ...row, available: 1 },
      { ...row, state: 'other' },
      row,
    ],
    seen: [false, id + '/assigned', id + '/soon/bad'],
    held: [null, held, id + '/unknown', id + '/assigned/extra'],
    options: { ...DEFAULTS, enabled: true, start: '24:00' },
    signedOut: 1,
    signInNeeded: 'yes',
    failures: -1,
    since: [],
    checked: 1e30,
  };
  const text = JSON.stringify({ sites: [damaged], pause: '0', active: 'bad', explained: 1 });
  writeFileSync(file, text);
  const { data } = openStore(file);
  assert.deepEqual(data, { sites: [site] });
  assert.deepEqual(backups(), [text]);
  assert.equal(countOverdue(data.sites, now), 1);
  assert.equal(collect(data.sites[0], now), undefined);
});

test('pending cleanup ignores malformed IDs and partitions still in use', (t) => {
  const { file } = fixture(t);
  const site = newSite(address);
  const pendingDeletion = [site.partition.toUpperCase(), null, 'bad', id, id];
  writeFileSync(file, JSON.stringify({ sites: [site], pendingDeletion }));
  assert.deepEqual(openStore(file).data, { sites: [site], pendingDeletion: [id] });
});

test('malformed lists and settings leave a usable address', (t) => {
  const { file } = fixture(t);
  const site = newSite(address);
  const damaged = { ...site, rows: {}, alarms: 2, devices: [], options: [], held: 1, seen: {} };
  writeFileSync(file, JSON.stringify({ sites: [damaged] }));
  assert.deepEqual(openStore(file).data.sites, [site]);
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
  const data = { sites: [site], active: address, pause: 0, explained: true };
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
