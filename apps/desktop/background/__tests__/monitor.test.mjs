import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { setImmediate } from 'node:timers/promises';
import test from 'node:test';
import { DEFAULTS } from '../../reminders/policy.mjs';
import { watchAccount, watchWindow } from '../account.mjs';
import { backgroundCourses } from '../reader.mjs';
import { Monitor } from '../monitor.mjs';
import { countOverdue } from '../overdue.mjs';
import { minute, nextCheck } from '../planner.mjs';

const day = minute * 1440;
const id = 'fbbf0ebe-2fbc-48a1-a88b-f34e98a31f38';
const enrolmentId = 'a0cbf79d-7452-4ac8-80b9-ae65306fa63e';
const item = {
  course: { id, title: '<img src=x>' },
  enrolmentId,
  state: 'not_started',
  available: true,
};

function setup(start = new Date(2026, 5, 1, 12).getTime()) {
  /** @type {(Omit<typeof item, 'course'> & {course: {id: string, title?: string}, dueAt?: string, endsAt?: string, enrolledAt?: string})[]} */
  const items = [{ ...item, dueAt: new Date(start + day).toISOString() }];
  const h = {
    now: start,
    items,
    notices: [],
    pages: [],
    calls: 0,
    state: {},
    power: {},
    pause: 0,
  };
  const actions = {
    clock: () => h.now,
    random: () => h.random ?? 0.5,
    read: async () => {
      h.calls++;
      if (h.failure) {
        throw Object.assign(new Error('Unavailable'), { retryAfter: h.retryAfter });
      }
      if (h.signedOut) {
        return backgroundCourses(async () => ({ status: 401 }), 'https://learn.example', id);
      }
      return { id: h.id ?? id, items: h.items };
    },
    power: () => h.power,
    commit: () => {
      h.disk = JSON.stringify(h.state);
    },
    show: (title, click) => {
      const notice = Object.assign(new EventEmitter(), {
        title,
        click,
        close: () => notice.emit('close'),
      });
      h.notices.push(notice);
      return notice;
    },
    pause: () => h.pause,
    close() {},
    open: (route, company) => {
      h.pages.push(route);
      h.company = company;
    },
  };
  h.restart = () => {
    h.state = JSON.parse(h.disk ?? '{}');
    h.monitor = new Monitor(h.state, actions);
  };
  h.advance = async (ms) => {
    h.now += ms;
    await h.monitor.tick();
  };
  h.restart();
  return h;
}

function pair(second = 'https://learn.example/courses') {
  const a = setup();
  const b = setup(a.now);
  a.state.address = 'https://learn.example/learner';
  b.state.address = second;
  const sites = [a.state, b.state];
  a.monitor.actions.sites = sites;
  b.monitor.actions.sites = sites;
  return [a, b];
}

const enabled = { ...DEFAULTS, enabled: true, quiet: false };

function delayedPoll(h) {
  const pending = Promise.withResolvers();
  const read = h.monitor.actions.read;
  h.monitor.actions.read = (automatic) => (automatic ? pending.promise : read());
  return { pending, poll: h.advance(day) };
}

test('a late automatic read cannot restore a course after a manual refresh', async () => {
  const h = setup();
  await h.monitor.save(enabled);
  const { pending, poll } = delayedPoll(h);
  const items = h.items;
  h.items = [];
  assert.deepEqual(await h.monitor.list(), []);
  pending.resolve({ id, items });
  await poll;
  assert.deepEqual(h.state.rows, []);
  assert.deepEqual(JSON.parse(h.disk).rows, []);
});

test('a superseded poll failure cannot delay the next check', async () => {
  const h = setup();
  await h.monitor.save(enabled);
  const { pending, poll } = delayedPoll(h);
  await h.monitor.refresh();
  const next = h.state.next;
  pending.reject(Object.assign(new Error('Unavailable'), { retryAfter: '7200' }));
  await poll;
  assert.equal(h.state.failures, 0);
  assert.equal(h.state.retryAt, undefined);
  assert.equal(h.state.next, next);
});

test('two addresses deliver each enrollment reminder once, even with overlapping reads', async () => {
  const [a, b] = pair();
  await Promise.all([a.monitor.save(enabled), b.monitor.save(enabled)]);
  assert.equal(a.notices.length + b.notices.length, 1);
  assert.deepEqual(a.state.seen, b.state.seen);
  b.items[0].dueAt = new Date(b.now + day + minute).toISOString();
  await b.monitor.refresh();
  assert.equal(a.notices.length + b.notices.length, 2);
});

test('a grouped notification includes only courses still waiting for a reminder', async () => {
  const [a, b] = pair();
  await a.monitor.save(enabled);
  b.items.push({ ...b.items[0], enrolmentId: id, course: { id: enrolmentId } });
  await b.monitor.save(enabled);
  assert.equal(b.notices.length, 1);
  await b.notices[0].click();
  assert.deepEqual(b.pages, ['/courses/' + enrolmentId]);
});

test('different learners, companies and origins keep separate reminders', async () => {
  for (const difference of ['learner', 'company', 'origin']) {
    const [a, b] = pair(difference === 'origin' ? 'https://other.example/courses' : undefined);
    if (difference === 'learner') {
      b.items[0].enrolmentId = id;
    }
    if (difference === 'company') {
      b.id = enrolmentId;
    }
    await a.monitor.save(enabled);
    await b.monitor.save(enabled);
    assert.equal(b.notices.length, 1);
  }
});

test('matching personal times notify once, and a later time still notifies', async () => {
  const [a, b] = pair();
  for (const h of [a, b]) {
    await h.monitor.choose(enrolmentId, h.now + minute);
  }
  await a.advance(minute);
  await b.advance(minute);
  assert.equal(a.notices.length + b.notices.length, 1);
  assert.deepEqual(b.state.alarms, []);
  await b.monitor.choose(enrolmentId, b.now + minute);
  await b.advance(minute);
  assert.equal(b.notices.length, 1);
});

test('restart and resume coalesce missed reminders, persist before display and recheck on click', async () => {
  const h = setup();
  await h.monitor.save({ ...DEFAULTS, enabled: true, quiet: false });
  assert.equal(h.notices.length, 1);
  assert.equal(await h.monitor.choose(enrolmentId, h.now + minute), true);
  assert.ok(!h.disk.includes('img'));
  h.restart();
  h.now += 120 * minute;
  await Promise.all([h.monitor.tick(), h.monitor.tick()]);
  assert.equal(h.notices.length, 2);
  assert.equal(h.notices[1].title, 'Course reminder');
  h.restart();
  await h.advance(minute);
  assert.equal(h.notices.length, 2);
  await h.notices[1].click();
  assert.deepEqual(h.pages, ['/courses/' + id]);
  assert.equal(h.company, id);
  h.items = [];
  await h.notices[0].click();
  assert.equal(h.pages.length, 1);
});

test('overnight quiet hours and a pause survive restart and hold both types exactly once', async () => {
  const h = setup(new Date(2026, 5, 1, 22).getTime());
  await h.monitor.save({ ...DEFAULTS, enabled: true });
  await h.monitor.choose(enrolmentId, h.now + minute);
  await h.advance(9 * 60 * minute);
  assert.equal(h.notices.length, 0);
  h.pause = h.now + 61 * minute;
  h.restart();
  await h.advance(60 * minute);
  assert.equal(h.notices.length, 0);
  await h.advance(minute);
  assert.equal(h.notices.length, 1);
  assert.deepEqual(h.state.alarms, []);
  h.restart();
  await h.advance(20 * minute);
  assert.equal(h.notices.length, 1);
});

test('personal reminders recheck the course between polls and can be canceled', async () => {
  const h = setup();
  await h.monitor.choose(enrolmentId, h.now + minute);
  h.monitor.cancel(enrolmentId);
  h.restart();
  await h.advance(minute);
  assert.equal(h.notices.length, 0);
  await h.monitor.choose(enrolmentId, h.now + minute);
  const count = h.calls;
  await h.advance(minute);
  assert.equal(h.calls, count + 1);
  assert.equal(h.notices.length, 1);
});

test('an offline alarm waits for a successful check after wake', async () => {
  const h = setup();
  await h.monitor.choose(enrolmentId, h.now + minute);
  h.power.offline = true;
  await h.advance(day);
  assert.equal(h.calls, 1);
  assert.equal(h.notices.length, 0);
  assert.equal(h.state.alarms.length, 1);
  h.power.offline = false;
  await h.advance(62 * minute);
  assert.equal(h.calls, 2);
  assert.equal(h.notices.length, 1);
  assert.deepEqual(h.state.alarms, []);
});

test('a personal reminder requires the same accessible, unfinished course and due date', async () => {
  for (const change of [
    { state: 'completed' },
    { available: false },
    null,
    { dueAt: null },
    { dueAt: new Date(Date.UTC(2026, 6, 1)).toISOString() },
  ]) {
    const h = setup();
    await h.monitor.choose(enrolmentId, h.now + minute);
    h.items = change ? [{ ...h.items[0], ...change }] : [];
    await h.advance(minute);
    assert.equal(h.calls, 2);
    assert.deepEqual(h.notices, []);
    assert.deepEqual(h.state.alarms, []);
  }
});

test('automatic reminders recheck at the deadline and when a pause ends', async () => {
  for (const paused of [false, true]) {
    const h = setup();
    if (paused) {
      h.pause = h.now + minute;
    } else {
      h.items[0].dueAt = new Date(h.now + minute).toISOString();
    }
    await h.monitor.save({ ...DEFAULTS, enabled: true, quiet: false, overdue: true });
    h.items = [];
    await h.advance(minute);
    assert.equal(h.calls, 2);
    assert.deepEqual(h.notices, []);
    assert.deepEqual(h.state.held, []);
  }
});

test('a read started before sleep cannot release an alarm after wake', async () => {
  const h = setup();
  await h.monitor.choose(enrolmentId, h.now + minute);
  const reading = h.advance(minute);
  h.now += day;
  h.monitor.resume();
  await reading;
  await h.advance(minute);
  assert.deepEqual(h.notices, []);
  assert.equal(h.calls, 2);
  h.items = [];
  await h.advance(2 * minute);
  assert.equal(h.calls, 3);
  assert.deepEqual(h.state.alarms, []);
  assert.deepEqual(h.notices, []);
});

test('failed verification preserves a due alarm and backs off across restart', async () => {
  const h = setup();
  await h.monitor.choose(enrolmentId, h.now + minute);
  h.failure = true;
  await h.advance(minute);
  h.restart();
  await h.advance(20 * minute);
  assert.equal(h.calls, 2);
  assert.deepEqual(h.notices, []);
  assert.equal(h.state.alarms.length, 1);
  h.failure = false;
  await h.advance(12 * minute);
  assert.equal(h.calls, 3);
  assert.equal(h.notices.length, 1);
  await h.advance(minute);
  assert.equal(h.notices.length, 1);
});

test('both Retry-After formats delay verification across restart', async () => {
  for (const seconds of [true, false]) {
    const h = setup();
    await h.monitor.choose(enrolmentId, h.now + minute);
    h.retryAfter = seconds ? '7200' : new Date(h.now + 121 * minute).toUTCString();
    h.failure = true;
    await h.advance(minute);
    h.failure = false;
    h.restart();
    await h.advance(119 * minute);
    await assert.rejects(h.monitor.list());
    assert.equal(h.calls, 2);
    assert.deepEqual(h.notices, []);
    await h.advance(3 * minute);
    assert.equal(h.calls, 3);
    assert.equal(h.notices.length, 1);
  }
});

test('overdue checks spread across five minutes after startup and resume', async () => {
  const checks = new Map();
  for (let i = 0; i < 5000; i++) {
    const h = setup();
    h.random = (i + 0.5) / 5000;
    h.disk = JSON.stringify({ id, options: enabled, next: h.now - minute });
    h.restart();
    if (i % 2) {
      h.now += day;
      h.monitor.resume();
    }
    await h.advance(0);
    assert.equal(h.calls, 0);
    for (let tick = 1; tick <= 20; tick++) {
      await h.advance(minute / 4);
      if (h.calls) {
        checks.set(tick, (checks.get(tick) ?? 0) + 1);
        break;
      }
    }
    assert.equal(h.calls, 1);
  }
  assert.equal(checks.size, 20);
  assert.ok([...checks.values()].every((count) => count === 250));
});

test('background floor, jitter, battery, offline, failure backoff and no restart burst', async () => {
  assert.equal(
    nextCheck(0, {}, () => 0),
    15 * minute,
  );
  assert.equal(
    nextCheck(0, { battery: true }, () => 0.5),
    31 * minute,
  );
  assert.equal(
    nextCheck(0, { offline: true }, () => 0),
    60 * minute,
  );
  const h = setup();
  await h.monitor.save(enabled);
  h.restart();
  await h.advance(15 * minute - 1);
  assert.equal(h.calls, 1);
  h.failure = true;
  await h.advance(3 * minute);
  assert.ok(h.state.next >= h.now + 30 * minute);
  await h.advance(15 * minute);
  assert.equal(h.calls, 2);
});

test('two hours with reminders off and no personal times make no background requests', async () => {
  const h = setup();
  await h.monitor.save(enabled);
  await h.monitor.save(DEFAULTS);
  h.restart();
  for (let tick = 0; tick < 480; tick++) {
    await h.advance(minute / 4);
  }
  assert.equal(h.calls, 1);
  assert.equal((await h.monitor.list()).length, 1);
  assert.equal(h.calls, 2);
});

test('new course reminders resume after an empty course list and an expired session', async () => {
  const h = setup();
  const options = { ...enabled, upcoming: false };
  h.items = [];
  await h.monitor.save(options);
  h.signedOut = true;
  await h.advance(20 * minute);
  h.restart();
  await h.advance(20 * minute);
  assert.equal(h.calls, 2);
  assert.deepEqual(h.monitor.preferences(), options);
  h.signedOut = false;
  await h.monitor.refresh();
  h.items = [{ ...item, enrolledAt: new Date(h.now + minute).toISOString() }];
  await h.advance(20 * minute);
  assert.deepEqual(
    h.notices.map(({ title }) => title),
    ['Sign in to your LMS to resume updates', 'A new course is ready'],
  );
});

test('an expired session pauses reminders until the same learner returns', async () => {
  const h = setup();
  await h.monitor.save(enabled);
  const at = h.now + 30 * minute;
  await h.monitor.choose(enrolmentId, at);
  h.signedOut = true;
  await h.advance(20 * minute);
  assert.deepEqual(h.state.options, enabled);
  assert.deepEqual(h.state.alarms, [{ key: enrolmentId, at }]);
  assert.equal(countOverdue([h.state], h.now + day), 0);
  assert.equal(await h.monitor.list(), null);
  h.restart();
  await h.advance(20 * minute);
  assert.equal(h.calls, 4);
  assert.deepEqual(
    h.notices.map(({ title }) => title),
    ['A course is due tomorrow', 'Sign in to your LMS to resume updates'],
  );
  h.signedOut = false;
  await h.monitor.refresh();
  assert.deepEqual(h.monitor.preferences(), enabled);
  assert.deepEqual(h.state.alarms, []);
  assert.equal(h.notices.at(-1).title, 'Course reminder');
  await h.advance(20 * minute);
  assert.equal(h.notices.length, 3);
});

test('a different or unknown learner at the same LMS starts with no reminders', async () => {
  for (const unknown of [false, true]) {
    const h = setup();
    await h.monitor.save(enabled);
    await h.monitor.choose(enrolmentId, h.now + day);
    h.signedOut = true;
    await h.advance(20 * minute);
    h.signedOut = false;
    h.items = unknown ? [] : [{ ...h.items[0], enrolmentId: id }];
    await h.monitor.refresh();
    assert.deepEqual(h.monitor.preferences(), DEFAULTS);
    assert.deepEqual(h.state.alarms, []);
    assert.deepEqual(h.state.seen, []);
    assert.equal(h.notices.length, 2);
  }
});

test('cookie expiry and a new sign-in both require a fresh learner check', async () => {
  for (const expired of [true, false]) {
    const h = setup();
    const cookies = Object.assign(new EventEmitter(), { get: async () => [{ value: id }] });
    const webContents = new EventEmitter();
    const window = { webContents, isDestroyed: () => false };
    h.state.address = 'https://learn.example/learner';
    await h.monitor.save(enabled);
    const at = h.now + day;
    await h.monitor.choose(enrolmentId, at);
    const site = { data: h.state, monitor: h.monitor, session: { cookies }, window };
    const stop = watchAccount(site);
    watchWindow(site);
    const cookie = { name: 'lms_refresh_token', domain: 'learn.example', path: '/' };
    if (expired) {
      cookies.emit('changed', {}, cookie, 'expired', true);
    } else {
      webContents.emit('did-start-navigation', {
        isMainFrame: true,
        url: 'https://learn.example/auth/sign-in',
      });
      h.items[0].enrolmentId = id;
    }
    assert.deepEqual(h.state.rows, []);
    cookies.emit('changed', {}, cookie, 'explicit', false);
    await setImmediate();
    stop();
    assert.equal(h.state.rows.length, 1);
    assert.equal(h.monitor.preferences().enabled, expired);
    assert.deepEqual(h.state.alarms, expired ? [{ key: enrolmentId, at }] : []);
  }
});

test('explicit sign-out clears settings and times even during a pause', async () => {
  for (const expired of [false, true]) {
    const h = setup();
    await h.monitor.save(enabled);
    await h.monitor.choose(enrolmentId, h.now + day);
    if (expired) {
      h.signedOut = true;
      await h.advance(20 * minute);
    }
    h.monitor.reset();
    h.signedOut = false;
    h.restart();
    assert.equal((await h.monitor.list())[0].reminder, null);
    assert.deepEqual(h.monitor.preferences(), DEFAULTS);
  }
});

test('session expiry warns once and stops asking even after restart', async () => {
  const h = setup();
  await h.monitor.choose(enrolmentId, h.now + day);
  h.signedOut = true;
  await h.advance(20 * minute);
  assert.equal(h.notices.length, 1);
  assert.match(h.notices[0].title, /Sign in/);
  assert.equal(h.state.alarms.length, 1);
  h.restart();
  await h.advance(day);
  assert.equal(h.calls, 2);
  assert.equal(h.notices.length, 1);
});

test('removal invalidates in-flight reads and old notification clicks', async () => {
  const h = setup();
  await h.monitor.save({ ...DEFAULTS, enabled: true, quiet: false });
  const pending = h.monitor.refresh();
  h.monitor.reset(true);
  assert.equal(await pending, null);
  await h.notices[0].click();
  assert.deepEqual(h.pages, []);
  assert.deepEqual(h.state.rows, []);
});

test('a pause crossing the due date keeps one reminder, even across a restart', async () => {
  const h = setup(Date.UTC(2026, 5, 2, 23, 50));
  h.items[0].dueAt = new Date(h.now + 15 * minute).toISOString();
  h.pause = h.now + 60 * minute;
  await h.monitor.save({ ...DEFAULTS, enabled: true, quiet: false });
  assert.equal(h.notices.length, 0);
  h.restart();
  await h.advance(61 * minute);
  assert.equal(h.notices.length, 1);
  assert.equal(h.notices[0].title, 'Course reminder');
  await h.advance(day);
  assert.equal(h.notices.length, 1);
});

test('restarting after both upcoming windows and the deadline gives one reminder', async () => {
  const h = setup(Date.UTC(2026, 2, 4, 12));
  h.items[0].dueAt = new Date(h.now + 7 * day - minute).toISOString();
  await h.monitor.save({ ...DEFAULTS, enabled: true, assigned: false, quiet: false });
  assert.deepEqual(h.notices, []);

  h.now += 7 * day;
  h.restart();
  await h.advance(5 * minute);
  assert.deepEqual(
    h.notices.map(({ title }) => title),
    ['Course reminder'],
  );
  h.restart();
  await h.advance(day);
  assert.equal(h.notices.length, 1);
});

test('a deadline missed while asleep is delivered once with current wording', async () => {
  const h = setup();
  h.items[0].dueAt = new Date(h.now + 4 * day).toISOString();
  await h.monitor.save({ ...DEFAULTS, enabled: true, quiet: false, overdue: true });
  await h.advance(2 * day);
  assert.equal(h.notices[0].title, 'A course is due soon');
  await h.advance(4 * day);
  assert.equal(h.notices[1].title, 'A course is overdue');
  h.restart();
  await h.advance(day);
  assert.equal(h.notices.length, 2);
});

test('only new enrollments since the category was enabled are announced once', async () => {
  const h = setup();
  h.items = [];
  await h.monitor.save({ ...enabled, assigned: false });
  h.items.push({ ...item, enrolledAt: new Date(h.now + 1000).toISOString() });
  h.now += minute;
  await h.monitor.save(enabled);
  assert.deepEqual(h.notices, []);
  h.items.push({ ...item, enrolmentId: id, enrolledAt: new Date(h.now + 1000).toISOString() });
  await h.advance(20 * minute);
  await h.advance(20 * minute);
  assert.deepEqual(
    h.notices.map(({ title }) => title),
    ['A new course is ready'],
  );
});

test('disabling notifications closes the active notice and stops automatic reminders', async () => {
  const h = setup();
  await h.monitor.save(enabled);
  let closed = false;
  h.notices[0].once('close', () => {
    closed = true;
  });
  await h.monitor.save(DEFAULTS);
  assert.ok(closed);
  h.items[0].dueAt = new Date(h.now + 2 * day).toISOString();
  await h.advance(day);
  assert.equal(h.notices.length, 1);
});

test('one private notification opens the course list for multiple courses', async () => {
  const h = setup();
  h.items.push({ ...h.items[0], enrolmentId: id, course: { id: enrolmentId } });
  await h.monitor.save(enabled);
  await h.monitor.save(enabled);
  assert.deepEqual(
    h.notices.map(({ title }) => title),
    ['2 course updates'],
  );
  await h.notices[0].click();
  assert.deepEqual(h.pages, ['/courses']);
});

test('changing company on click closes reminders only for that address', async () => {
  const [a, b] = pair('https://other.example/learner');
  await a.monitor.save(enabled);
  await b.monitor.save(enabled);
  let closed = 0;
  a.notices[0].once('close', () => closed++);
  a.id = enrolmentId;
  await a.notices[0].click();
  assert.deepEqual(a.pages, []);
  assert.equal(closed, 1);
  assert.equal(a.monitor.preferences().enabled, false);
  assert.equal(b.monitor.preferences().enabled, true);
});

test('Today lists each active dated enrollment once in due date order', async () => {
  const h = setup();
  assert.equal(h.calls, 0);
  const first = h.items[0];
  h.items.unshift({
    ...first,
    course: { id: enrolmentId, title: 'Field notes' },
    enrolmentId: id,
    state: 'in_progress',
    dueAt: new Date(h.now + 3 * day).toISOString(),
  });
  h.items.push(first);
  for (const change of [
    { state: 'completed' },
    { ended: true },
    { dueAt: null },
    { dueAt: 'bad' },
    { available: false },
  ]) {
    h.items.push({ ...first, enrolmentId: '328c78a3-e045-4b92-a492-ba8ec09db893', ...change });
  }
  const rows = await h.monitor.list();
  assert.deepEqual(
    rows.map((row) => row.title),
    [item.course.title, 'Field notes'],
  );
  assert.equal(rows[1].started, true);
  assert.deepEqual(h.state.alarms, []);
});

test('Today checks the current course and access period before opening or scheduling', async () => {
  const h = setup();
  h.items[0].endsAt = new Date(h.now + minute).toISOString();
  for (const at of [null, h.now - 5, NaN, h.now + minute]) {
    assert.equal(await h.monitor.choose(enrolmentId, at), false);
  }
  assert.equal(await h.monitor.choose('missing', h.now + 1000), false);
  assert.deepEqual(h.state.alarms, []);
  assert.ok(await h.monitor.choose(enrolmentId));
  h.items[0].course = { id: 'invalid' };
  assert.equal(await h.monitor.choose(enrolmentId), false);
  assert.deepEqual(h.pages, ['/courses/' + id]);
});

test('rescheduling replaces the original time and canceling clears it from Today', async () => {
  const h = setup();
  await h.monitor.choose(enrolmentId, h.now + minute);
  await h.monitor.choose(enrolmentId, h.now + 2 * day);
  assert.equal((await h.monitor.list())[0].reminder, h.now + 2 * day);
  await h.advance(day);
  h.monitor.cancel(enrolmentId);
  await h.advance(day);
  assert.deepEqual(h.notices, []);
  assert.equal((await h.monitor.list())[0].reminder, null);
});

test('removing an address during a read cancels pending choices', async () => {
  const h = setup();
  const choosing = h.monitor.choose(enrolmentId, h.now + minute);
  const saving = h.monitor.save(enabled);
  h.monitor.reset(true);
  assert.equal(await choosing, false);
  await saving;
  assert.deepEqual(h.notices, []);
  assert.deepEqual(h.state.alarms, []);
  assert.equal(h.monitor.preferences().enabled, false);
});
