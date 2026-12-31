import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import test from 'node:test';
import { DEFAULTS } from '../../reminders/policy.mjs';
import { countOverdue } from '../overdue.mjs';
import { collect } from '../planner.mjs';
import { newSite, openStore } from '../store.mjs';
import { address, id, now, row, alarm, held, fixture } from './store-fixture.mjs';

test('each damaged file is kept intact and the next start reads the repaired settings', (t) => {
  const { file, backups } = fixture(t);
  const originals = ['', '{"sites":[', 'null', '[]', '{"sites":true}', '{"sites":[null,3]}'];
  assert.equal(openStore(file).recovered, false);
  for (const text of originals) {
    writeFileSync(file, text);
    const store = openStore(file);
    assert.deepEqual(store.data, { version: 1, sites: [] });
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
  const expected = { version: 1, sites: [first, other], active: other.address, pause: now };
  assert.deepEqual(openStore(file).data, expected);
  assert.deepEqual(openStore(file).data, expected);
  assert.deepEqual(backups(), [text]);
});

function damagedSite(site) {
  return {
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
}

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
  const damaged = damagedSite(site);
  const text = JSON.stringify({ sites: [damaged], pause: '0', active: 'bad', explained: 1 });
  writeFileSync(file, text);
  const { data } = openStore(file);
  assert.deepEqual(data, { version: 1, sites: [site] });
  assert.deepEqual(backups(), [text]);
  assert.equal(countOverdue(data.sites, now), 1);
  assert.equal(collect(data.sites[0], now), undefined);
});

test('pending cleanup ignores malformed IDs and partitions still in use', (t) => {
  const { file } = fixture(t);
  const site = newSite(address);
  const pendingDeletion = [site.partition.toUpperCase(), null, 'bad', id, id];
  writeFileSync(file, JSON.stringify({ sites: [site], pendingDeletion }));
  assert.deepEqual(openStore(file).data, { version: 1, sites: [site], pendingDeletion: [id] });
});

test('malformed lists and settings leave a usable address', (t) => {
  const { file } = fixture(t);
  const site = newSite(address);
  const damaged = { ...site, rows: {}, alarms: 2, devices: [], options: [], held: 1, seen: {} };
  writeFileSync(file, JSON.stringify({ sites: [damaged] }));
  assert.deepEqual(openStore(file).data.sites, [site]);
});
