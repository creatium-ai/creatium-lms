// The mock must refuse a change made from older names as the real API does, and only that.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { unlessMoved } from '../../mock-api/changed-meanwhile.ts';

const NOW = { name: 'Theirs', description: null, parentId: 'west' };
const DONE = { status: 200, body: null };

/** The fields a change was refused for, or what was handed on to be saved. */
function outcome(now, body) {
  let saved = null;
  const answer = unlessMoved(now, body, (sent) => {
    saved = sent;
    return DONE;
  });
  return answer === DONE ? { saved } : answer.body.error.details.map(({ path }) => path);
}

test('names each field that is neither what was seen nor what is sent', () => {
  const was = { name: 'Old', description: 'Old', parentId: 'west' };
  const sent = { name: 'Mine', description: 'Mine', parentId: 'east' };
  assert.deepEqual(outcome(NOW, { ...sent, was }), ['name', 'description']);
});

test('saves over what was seen, and hands on the change without `was`', () => {
  const change = { name: 'Mine', was: { name: 'Theirs' } };
  assert.deepEqual(outcome(NOW, change), { saved: { name: 'Mine' } });
  const cleared = { description: 'Mine', was: { description: '' } };
  assert.deepEqual(outcome(NOW, cleared), { saved: { description: 'Mine' } });
});

test('is no conflict when it is so already, when nothing was seen, or for nothing at all', () => {
  assert.deepEqual(outcome(NOW, { name: 'Theirs', was: { name: 'Old' } }), {
    saved: { name: 'Theirs' },
  });
  assert.deepEqual(outcome(NOW, { name: 'Mine' }), { saved: { name: 'Mine' } });
  assert.deepEqual(outcome(NOW, { name: 'Mine', was: { parentId: 'old' } }), {
    saved: { name: 'Mine' },
  });
  assert.deepEqual(outcome(undefined, { name: 'Mine', was: { name: 'Old' } }), {
    saved: { name: 'Mine' },
  });
  assert.deepEqual(outcome(NOW, undefined), { saved: undefined });
});
