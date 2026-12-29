import assert from 'node:assert/strict';
import test from 'node:test';
import { countOverdue, overlay } from '../overdue.mjs';

test('badge counts distinct active courses across sites and clears on removal', () => {
  const now = Date.now();
  const row = {
    course: { id: '92e82ca8-98d9-435e-a496-4d0bd7e45bf0' },
    enrolmentId: '597253e5-8cb3-44c0-83ef-e890670f5350',
    state: 'in_progress',
    available: true,
    dueAt: new Date(now).toISOString(),
  };
  const sites = [{ rows: [row, row] }, { rows: [row] }, { rows: [{ ...row, ended: true }] }];
  assert.equal(countOverdue(sites, now - 1), 0);
  assert.equal(countOverdue(sites, now), 2);
  sites.shift();
  assert.equal(countOverdue(sites, now), 1);
  sites.shift();
  assert.equal(countOverdue(sites, now), 0);
});

test('Windows overlay has transparent corners and distinct single, double and overflow glyphs', () => {
  assert.equal(overlay(1).readUInt32LE(0), 0);
  assert.notDeepEqual(overlay(9), overlay(10));
  assert.notDeepEqual(overlay(99), overlay(100));
  assert.deepEqual(overlay(100), overlay(101));
});
