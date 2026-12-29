// What waits in a published course, in the mock API as in the real one.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  askThroughAssistant,
  decideOnWaiting,
  listWaiting,
} from '../../mock-api/waiting-changes.ts';

const change = (id, shown) => ({
  id,
  kind: 'details',
  name: 'Safety',
  askedBy: 'Asha Rao',
  assistant: 'claude',
  askedAt: '2026-12-28T04:00:00.000Z',
  shown,
});
const shown = { before: { title: 'Safety' }, after: { title: 'Fire safety' } };
const course = () => ({ id: 'c1', title: 'Safety', published: true });
const idsOf = (token) => listWaiting(token, 'c1').body.changes.map(({ id }) => id);

test('the first decision counts, and a later one hears which it was', () => {
  const safety = course();
  askThroughAssistant('first', 'c1', [change('a', shown), change('b', shown)]);
  assert.deepEqual(idsOf('first'), ['a', 'b']);

  assert.equal(decideOnWaiting('first', safety, 'a', 'apply').body.state, 'applied');
  assert.equal(safety.title, 'Fire safety');
  assert.equal(decideOnWaiting('first', safety, 'a', 'discard').body.state, 'applied');
  assert.deepEqual(idsOf('first'), ['b']);
});

test('one that no longer fits is refused and still waits, until it is discarded', () => {
  const safety = course();
  askThroughAssistant('stale', 'c1', [change('a', null)]);
  assert.equal(decideOnWaiting('stale', safety, 'a', 'apply').status, 409);
  assert.deepEqual(idsOf('stale'), ['a']);
  assert.equal(decideOnWaiting('stale', safety, 'a', 'discard').body.state, 'discarded');
  assert.equal(safety.title, 'Safety');
});

test('another course and another person have none of it', () => {
  askThroughAssistant('mine', 'c1', [change('a', shown)]);
  assert.deepEqual(idsOf('theirs'), []);
  assert.equal(decideOnWaiting('mine', { ...course(), id: 'c2' }, 'a', 'apply').status, 404);
});
