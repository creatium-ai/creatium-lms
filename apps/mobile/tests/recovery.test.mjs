import assert from 'node:assert/strict';
import test from 'node:test';
import { recovery } from '../src/home.ts';

const address = 'https://learn.example/harbor';
const saved = { site: { address }, opened: true };

function recover(work, initial = saved) {
  let current = initial;
  let remembered = saved.site;
  const action = recovery(
    initial,
    work,
    () => (remembered = null),
    (next) => (current = next),
  );
  assert.equal(remembered, saved.site);
  action?.onPress();
  return { current, remembered, label: action?.label };
}

test('a saved LMS can be forgotten from the error screen', () => {
  const result = recover(null);
  assert.equal(result.label, 'Scan another code');
  assert.equal(result.remembered, null);
  assert.deepEqual(result.current, { site: null, opened: false });
});

test('leaving a first visit keeps the previous LMS', () => {
  const trial = { site: { address: 'https://other.example/' }, opened: false };
  const result = recover(null, trial);
  assert.equal(result.remembered, saved.site);
  assert.deepEqual(result.current, { site: null, opened: false });
});

test('a work build can only return to its own home', () => {
  for (const work of [address, address + '/']) {
    assert.deepEqual(recover(work), { current: saved, remembered: saved.site, label: undefined });
  }
  const work = 'https://work.example/team-1';
  const result = recover(work);
  assert.equal(result.label, 'Use my work email');
  assert.equal(result.remembered, null);
  assert.deepEqual(result.current, { site: { address: work }, opened: false });
});
