// The mock API refuses a change to what someone else changed since, as the real one does.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { changedMeanwhile } from '../../mock-api/changed-meanwhile.ts';

const VERSION = '00000000-0000-4000-8000-0000000000aa';
const refused = (course, body) =>
  (changedMeanwhile(course, body)?.body.error.details ?? []).map(({ path }) => path);

test('a category is compared, whatever the letter case', () => {
  const course = { category: 'Sales' };
  const file = (category, was) => refused(course, { category, was: { category: was } });
  assert.deepEqual(file('Safety', 'Onboarding'), ['category']);
  assert.deepEqual(file('Safety', null), ['category']);
  assert.deepEqual(file('Safety', 'sales'), []);
  assert.deepEqual(file('Sales', 'Onboarding'), []);
  assert.deepEqual(refused(course, { category: 'Safety' }), []);
});

test('a chosen picture does not take the place of an uploaded one that was not seen', () => {
  const course = { coverVersion: VERSION };
  const photo = { coverPhoto: 'desk-forest' };
  assert.deepEqual(refused(course, { ...photo, was: { coverVersion: null } }), ['coverVersion']);
  assert.deepEqual(refused(course, { ...photo, was: { coverVersion: VERSION } }), []);
  assert.deepEqual(refused(course, photo), []);
  assert.deepEqual(refused(course, { title: 'Mine', was: { coverVersion: null } }), []);
  assert.deepEqual(
    refused({ coverVersion: null }, { ...photo, was: { coverVersion: VERSION } }),
    [],
  );
});
