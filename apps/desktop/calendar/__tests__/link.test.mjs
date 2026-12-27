import assert from 'node:assert/strict';
import test from 'node:test';
import { Subscription } from '../link.mjs';

const origin = 'https://example.org';
const stamp = '2026-08-01T10:00:00.000Z';
const later = '2026-08-02T10:00:00.000Z';
function mock(since = null) {
  const state = { id: 'one', since, writes: [], copies: 0 };
  const call = async (_id, replaces) => {
    if (replaces === undefined) {
      return { id: state.id, since: state.since };
    }
    state.writes.push(replaces);
    state.since = later;
    const url = (state.origin ?? origin) + '/learner-api/calendar/' + 'x'.repeat(43) + '.ics';
    return { id: state.id, since: later, url };
  };
  state.link = new Subscription(origin, call, () => {
    state.copies++;
  });
  return state;
}
test('no write for a read or a copy, only the confirmed version can be replaced', async () => {
  const state = mock(stamp);
  assert.equal(await state.link.act('read'), 'existing');
  assert.equal(await state.link.act('make'), 'failed');
  assert.equal(await state.link.act('replace'), 'ready');
  assert.equal(await state.link.act('copy'), 'copied');
  assert.deepEqual(state.writes, [stamp]);
  assert.equal(state.copies, 1);
  state.since = null;
  assert.equal(await state.link.act('copy'), 'changed');
  assert.equal(state.copies, 1);
});
test('creation uses null, rejects foreign links and drops access on sign-out', async () => {
  const state = mock();
  assert.equal(await state.link.act('read'), 'new');
  assert.equal(await state.link.act('make'), 'ready');
  assert.deepEqual(state.writes, [null]);
  state.id = 'two';
  assert.equal(await state.link.act('copy'), 'auth');
  assert.equal(state.copies, 0);
  state.link.close();
  assert.equal(await state.link.act('copy'), 'failed');
  const wrong = mock();
  wrong.origin = 'https://example.net';
  await wrong.link.act('read');
  assert.equal(await wrong.link.act('make'), 'failed');
  assert.equal(wrong.copies, 0);
});
test('stale confirmation, exceptions and overlapping clicks return only a status', async () => {
  const state = mock(stamp);
  await state.link.act('read');
  state.since = later;
  assert.equal(await state.link.act('replace'), 'changed');
  assert.deepEqual(state.writes, []);
  const link = new Subscription(origin, async () => {
    throw new Error('untrusted');
  });
  assert.deepEqual(await Promise.all([link.act('read'), link.act('read')]), ['failed', 'failed']);
});
