import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULTS, isQuiet, upcoming, summarize, validOptions } from '../reminders/policy.mjs';
import { CourseWatch } from '../reminders/watch.mjs';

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

function fixture() {
  const state = {
    now: NOW,
    snapshot: { id: 'school', items: [row] },
    reads: 0,
    shown: [],
    opens: [],
    closed: 0,
  };
  const watch = new CourseWatch({
    clock: () => state.now,
    schedule: (tick) => {
      state.tick = tick;
      return () => {
        state.tick = undefined;
      };
    },
    read: async () => {
      state.reads += 1;
      return state.snapshot;
    },
    show: (title, click) => {
      state.shown.push({ title, click });
      return {
        close() {
          state.closed += 1;
        },
      };
    },
    open: (route) => state.opens.push(route),
  });
  return { state, watch };
}

test('deduplicates within a window, keeps course names private and opens only a valid course', async () => {
  const { state, watch } = fixture();
  assert.equal(state.reads, 0);
  await watch.save(options);
  await state.tick();
  await watch.save(options);
  assert.equal(state.shown.length, 1);
  assert.ok(!state.shown[0].title.includes(row.course.title));
  assert.deepEqual(summarize(events({})), {
    title: 'A course is due tomorrow',
    path: '/courses/' + id,
  });
});

test('click rechecks membership, current company and access', async () => {
  const { state, watch } = fixture();
  await watch.save(options);
  const { click } = state.shown[0];
  await click();
  state.snapshot.items = [{ ...row, available: false }];
  await click();
  state.snapshot = { id: 'other', items: [row] };
  await click();
  assert.deepEqual(state.opens, ['/courses/' + id]);
  await state.tick();
  assert.ok(!watch.preferences().enabled);
});

test('a new enrolment after opt-in produces just one reminder', async () => {
  const { state, watch } = fixture();
  await watch.save({ ...options, upcoming: false });
  assert.deepEqual(state.shown, []);
  state.now += 10000;
  state.snapshot.items = [{ ...row, enrolledAt: new Date(NOW + 1000).toISOString() }];
  await state.tick();
  await state.tick();
  assert.deepEqual(
    state.shown.map(({ title }) => title),
    ['A new course is ready'],
  );
});

test('quiet hours defer announcements, with no delivery while off', async () => {
  const { state, watch } = fixture();
  const local = new Date(NOW).toTimeString().slice(0, 5);
  const end = new Date(NOW + 60000).toTimeString().slice(0, 5);
  await watch.save({ ...options, quiet: true, start: local, end });
  assert.deepEqual(state.shown, []);
  state.now += 120000;
  await state.tick();
  assert.equal(state.shown.length, 1);
  await watch.save(DEFAULTS);
  assert.equal(state.closed, 1);
  assert.equal(state.tick, undefined);
  await state.shown[0].click();
  assert.deepEqual(state.opens, []);
});

test('closing or disabling during an in-flight read cannot re-enable it', async () => {
  const { state, watch } = fixture();
  const { promise, resolve } = Promise.withResolvers();
  state.snapshot = promise;
  const enabling = watch.save(options);
  watch.stop();
  resolve({ id: 'school', items: [row] });
  await enabling;
  assert.deepEqual(state.shown, []);
  assert.equal(state.tick, undefined);
  assert.ok(!watch.preferences().enabled);
});

test('sign-out stops one window without affecting another', async () => {
  const a = fixture();
  const b = fixture();
  await a.watch.save(options);
  await b.watch.save(options);
  a.state.snapshot = null;
  await a.state.tick();
  assert.equal(a.state.closed, 1);
  assert.ok(!a.watch.preferences().enabled);
  assert.ok(b.watch.preferences().enabled);
  assert.equal(b.state.closed, 0);
});

test('enrolments added while that category is off are not backfilled', async () => {
  const { state, watch } = fixture();
  state.snapshot.items = [];
  await watch.save({ ...options, assigned: false });
  state.now += 10000;
  state.snapshot.items = [{ ...row, dueAt: null, enrolledAt: new Date(NOW + 1000).toISOString() }];
  await watch.save(options);
  assert.equal(state.shown.length, 0);
});

test('one grouped notification takes the learner to their own courses', async () => {
  const { state, watch } = fixture();
  state.snapshot.items.push({
    ...row,
    enrolmentId: '48467b53-480a-4994-823a-d08f6ff04a3f',
    course: { id: 'a7bec5d1-5a72-40f8-81c8-ec22c6b2d4ca' },
  });
  await watch.save(options);
  assert.equal(state.shown.length, 1);
  assert.equal(state.shown[0].title, '2 course updates');
  await state.shown[0].click();
  assert.deepEqual(state.opens, ['/courses']);
});
