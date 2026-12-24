import assert from 'node:assert/strict';
import { test } from 'node:test';
import { firstAdminPage } from '../../mock-api/first-admin.ts';

const PERSON = { firstName: 'Kit', lastName: 'Aspen', email: 'kit@example.test' };
const WORDS = ['forest', 'path'].join('-');
const VALID = { ...PERSON, password: [WORDS, '42'].join('-') };

test('a refused password leaves the new install open for another try', () => {
  const page = firstAdminPage();
  assert.deepEqual(page.get().body, { state: 'open' });
  const short = page.post({ ...PERSON, password: 'a1' });
  assert.equal(short.status, 400);
  assert.equal(short.body.error.details[0].path, 'body.password');

  const refused = page.post({ ...PERSON, password: WORDS });
  assert.equal(refused.body.error.code, 'validation_failed');
  assert.deepEqual(refused.body.error.details, [
    { path: 'body.password', message: 'Use at least one number.' },
  ]);
  assert.deepEqual(page.get().body, { state: 'open' });
  assert.deepEqual(page.post(VALID), { status: 200, body: { state: 'done' } });
});

test('the first account closes only its own install, even to an old form', () => {
  const page = firstAdminPage();
  const other = firstAdminPage();
  page.post(VALID);
  assert.deepEqual(page.get().body, { state: 'done' });
  const late = page.post({ ...VALID, email: 'fern@example.test' });
  assert.equal(late.status, 409);
  assert.equal(late.body.error.code, 'conflict');
  assert.deepEqual(other.get().body, { state: 'open' });
});
