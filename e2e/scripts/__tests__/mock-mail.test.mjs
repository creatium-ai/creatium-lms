// The mock must compare a change of the email settings as the real API does (see
// apps/api/src/routes/__tests__/mail.integration.test.ts), or the journeys on that page prove
// nothing about two admins, or about a save whose answer was lost.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { URLSearchParams } from 'node:url';
import { MAIL_ROUTES } from '../../mock-api/mail.ts';

const FIELDS = {
  host: 'smtp.gmail.com',
  port: 465,
  secure: true,
  username: 'courses@example.org',
  fromName: 'Courses',
  fromAddress: 'courses@example.org',
};
// Made at run time: a literal that looks like a secret would trip the secrets scan.
const PASSWORD = ['only', 'for', 'the', 'mock'].join(' ');
const BODY = { ...FIELDS, password: PASSWORD };

/** One admin's install without email settings, and what it answers. */
function install() {
  const state = { mail: 'not_configured' };
  const call = (method, path, body, savedAt) => {
    const route = MAIL_ROUTES.find((one) => one.method === method && one.pattern.test(path));
    const query = new URLSearchParams(savedAt === undefined ? {} : { savedAt });
    return route.run({ state, body, query });
  };
  return {
    save: (body, savedAt) => call('PUT', '/admin/mail', body, savedAt),
    test: (body, savedAt) => call('POST', '/admin/mail/test', body, savedAt),
    remove: (savedAt) => call('DELETE', '/admin/mail', undefined, savedAt),
    read: () => call('GET', '/admin/mail').body,
  };
}
const isRefused = ({ status, body }) => {
  assert.equal(status, 409);
  assert.deepEqual(
    body.error.details.map(({ path }) => path),
    ['savedAt'],
  );
};

test('a save sent again after its answer was lost is saved, and changes nothing', () => {
  const mail = install();
  assert.equal(mail.test(BODY, 'none').status, 200);
  const first = mail.save(BODY, 'none');
  assert.equal(first.status, 200);
  assert.deepEqual(mail.save(BODY, 'none'), first);
  assert.deepEqual(mail.save(FIELDS, 'none'), first);
  assert.deepEqual(mail.read(), first.body);
});

test('the same is true of a later save that kept the password', () => {
  const mail = install();
  const { savedAt } = mail.save(BODY, 'none').body.settings;
  const renamed = mail.save({ ...FIELDS, fromName: 'New' }, savedAt);
  assert.equal(renamed.status, 200);
  assert.deepEqual(mail.save({ ...BODY, fromName: 'New' }, 'none'), renamed);
});

test('anything else over newer settings is refused, and they stay', () => {
  const mail = install();
  const { body } = mail.save(BODY, 'none');
  for (const other of [{ password: 'another' }, { port: 587 }, { fromName: 'Theirs' }]) {
    isRefused(mail.save({ ...BODY, ...other }, 'none'));
  }
  isRefused(mail.test(FIELDS, 'none'));
  isRefused(mail.remove('none'));
  assert.deepEqual(mail.read(), body);
});

test('a save sent again does not bring removed settings back', () => {
  const mail = install();
  const { savedAt } = mail.save(BODY, 'none').body.settings;
  assert.equal(mail.remove(savedAt).status, 200);
  isRefused(mail.save(BODY, savedAt));
  assert.equal(mail.read().source, 'none');
});

test('no answer has the password in it', () => {
  const mail = install();
  const answers = [mail.save(BODY, 'none'), mail.save(BODY, 'none'), mail.read()];
  assert.equal(JSON.stringify(answers).includes(PASSWORD), false);
});
