import assert from 'node:assert/strict';
import test from 'node:test';
import { Schedule } from '../today/schedule.mjs';

const now = Date.parse('2026-12-27T14:00:00Z');
const DAY = 86400000;
const enrolmentId = '2ee78b7f-2c10-4168-aa44-8dff30174df8';
const courseId = 'b7da7951-be57-40cf-a0fc-97f7785c0cc4';
const item = {
  enrolmentId,
  course: { id: courseId, title: 'Fire safety basics' },
  available: true,
  state: 'not_started',
  dueAt: new Date(now + DAY).toISOString(),
};
const next = {
  ...item,
  enrolmentId: 'bd1db86e-d666-43d7-a7d7-a7e117699662',
  course: { id: '82e75ee4-91be-42a3-acb6-035d7688e833', title: 'Code of conduct' },
  state: 'in_progress',
  dueAt: new Date(now + DAY * 3).toISOString(),
};

function setup() {
  const state = {
    time: now,
    data: { id: 'company', items: [next, item] },
    opened: [],
    shown: [],
    reads: 0,
  };
  const schedule = new Schedule({
    read: async () => {
      state.reads += 1;
      return state.data;
    },
    open: (route) => state.opened.push(route),
    present: (id) => state.shown.push(id),
    clock: () => state.time,
    later: (task, delay) => {
      state.task = task;
      state.delay = delay;
      return () => {
        state.task = undefined;
      };
    },
  });
  return { schedule, state };
}

test('idle by default, sorted by date, no closed, invalid, duplicate or undated records', async () => {
  const { schedule, state } = setup();
  assert.equal(state.reads, 0);
  assert.equal(state.task, undefined);
  state.data.items.push(item);
  for (const change of [
    { state: 'completed' },
    { ended: true },
    { dueAt: null },
    { dueAt: 'bad' },
    { available: false },
  ]) {
    state.data.items.push({
      ...item,
      enrolmentId: '328c78a3-e045-4b92-a492-ba8ec09db893',
      ...change,
    });
  }
  const rows = await schedule.list();
  assert.deepEqual(
    rows.map((r) => r.title),
    ['Fire safety basics', 'Code of conduct'],
  );
  assert.ok(rows[1].started);
  assert.equal(state.task, undefined);
});

test('rejects past and invalid reminders or a time after course access', async () => {
  const { schedule, state } = setup();
  state.data.items = [{ ...item, endsAt: new Date(now + 2000).toISOString() }];
  for (const value of [null, now - 5, NaN, now + 2000]) {
    assert.equal(await schedule.remind(enrolmentId, value), false);
  }
  assert.equal(await schedule.remind('missing', now + 1000), false);
  assert.equal(state.task, undefined);
});

test('reschedule replaces the original and removing cancels a queued callback', async () => {
  const { schedule, state } = setup();
  await schedule.remind(enrolmentId, now + 1000);
  const old = state.task;
  await schedule.remind(enrolmentId, now + 2000);
  const current = state.task;
  assert.equal((await schedule.list())[0].reminder, now + 2000);
  await old();
  schedule.remove(enrolmentId);
  state.time += 2500;
  await current();
  assert.deepEqual(state.shown, []);
  assert.equal((await schedule.list())[0].reminder, null);
});

test('long timers are bounded, rechecked and shown once in their own window', async () => {
  const { schedule, state } = setup();
  const other = setup();
  await schedule.remind(next.enrolmentId, now + DAY * 2);
  assert.equal(state.delay, DAY);
  state.time += DAY;
  await state.task();
  assert.deepEqual(state.shown, []);
  state.time += DAY;
  const fire = state.task;
  await fire();
  await fire();
  assert.deepEqual(state.shown, [next.enrolmentId]);
  assert.deepEqual(other.state.shown, []);
  assert.equal((await schedule.list())[1].reminder, null);
});

test('checks the current enrolment before opening and never accepts an arbitrary link', async () => {
  const { schedule, state } = setup();
  assert.ok(await schedule.visit(enrolmentId));
  state.data.items = [{ ...item, course: { id: 'https://example.org' } }];
  assert.equal(await schedule.visit(enrolmentId), false);
  assert.deepEqual(state.opened, ['/courses/' + courseId]);
});

test('a changed company, sign-out or completed course cancels the pending reminder', async () => {
  for (const snapshot of [
    null,
    { id: 'other', items: [item] },
    { id: 'company', items: [{ ...item, state: 'completed' }] },
  ]) {
    const { schedule, state } = setup();
    await schedule.remind(enrolmentId, now + 1000);
    state.data = snapshot;
    state.time += 2000;
    await state.task();
    assert.deepEqual(state.shown, []);
    assert.equal(state.task, undefined);
  }
});

test('closing the learner window invalidates in-flight reads', async () => {
  const { schedule, state } = setup();
  const { promise, resolve } = Promise.withResolvers();
  state.data = promise;
  const attempt = schedule.remind(enrolmentId, now + 1000);
  schedule.stop();
  resolve({ id: 'company', items: [item] });
  assert.equal(await attempt, false);
  assert.equal(state.task, undefined);
});
