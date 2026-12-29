import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULTS, isQuiet, upcoming, summarize, validOptions } from '../reminders/policy.mjs';

const NOW = Date.parse('2026-12-27T10:00:00Z');
const tomorrow = '2026-12-28T23:59:59Z';
const options = { ...DEFAULTS, enabled: true, quiet: false, overdue: true };
const id = '743606eb-e579-41fb-bea1-a028a98909e1';
const row = {
  enrolmentId: '623dd693-0524-488b-aff5-a56a990415f8',
  course: { id, title: 'Private course title' },
  enrolledAt: '2026-11-01T09:00:00Z',
  available: true,
  state: 'in_progress',
  dueAt: tomorrow,
};
const events = (change) => upcoming([{ ...row, ...change }], options, NOW, NOW);

test('reminders are opt-in, with validated local quiet hours including overnight', () => {
  assert.equal(DEFAULTS.enabled, false);
  assert.ok(validOptions(DEFAULTS));
  assert.ok(!validOptions({ ...options, enabled: 'yes' }));
  assert.ok(!validOptions({ ...options, start: '24:60' }));
  assert.ok(!validOptions({ ...DEFAULTS, start: DEFAULTS.end }));
  assert.ok(!validOptions({ ...options, assigned: false, upcoming: false, overdue: false }));
  const at = (hour) => new Date(2026, 11, 27, hour).getTime();
  for (const hour of [21, 23, 0, 7]) {
    assert.ok(isQuiet(DEFAULTS, at(hour)));
  }
  assert.ok(!isQuiet(DEFAULTS, at(8)));
  assert.ok(!isQuiet(options, at(23)));
  assert.ok(isQuiet({ ...DEFAULTS, start: '09:00', end: '16:00' }, at(10)));
});

test('uses the LMS due day in UTC, and only the first day overdue', () => {
  assert.match(events({})[0].title, /tomorrow/);
  assert.match(events({ dueAt: '2026-12-30T23:59:00Z' })[0].title, /3 days/);
  assert.match(events({ dueAt: '2026-12-27T09:00:00Z' })[0].title, /overdue/);
  for (const dueAt of [null, 'bad', '2026-12-29T00:00:00Z', '2026-12-26T09:00:00Z']) {
    assert.deepEqual(events({ dueAt }), []);
  }
});

test('rejects closed, unavailable, completed and malformed courses', () => {
  for (const change of [
    { ended: true },
    { available: false },
    { state: 'completed' },
    { countedAs: 'ended' },
    { endsAt: '2026-12-26T00:00:00Z' },
    { course: { id: 'https://elsewhere.invalid' } },
    { enrolmentId: null },
  ]) {
    assert.deepEqual(events(change), []);
  }
});

test('a single reminder uses a generic title and the course path', () => {
  assert.deepEqual(summarize(events({})), {
    title: 'A course is due tomorrow',
    path: '/courses/' + id,
  });
});
