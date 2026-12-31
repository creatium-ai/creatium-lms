import { describe, expect, it } from 'vitest';
import { adminCalls } from '../admin-api.js';
import { tokenSource } from '../token.js';
import { createAccount, findAccount, hasWayIn, setPassword } from '../users.js';
import { ADMIN, fakeHttp, faultOf, ok, SETTINGS, tokenAnswer } from './fake-http.js';

const EMAIL = 'ada@example.org';
const ADA = { id: 'u-ada', username: EMAIL, email: EMAIL, enabled: true };

/** The calls of one test, signed in already: `fake.asked[0]` is the token request. */
function world(...answers: Parameters<typeof fakeHttp>) {
  const fake = fakeHttp(tokenAnswer(), ...answers);
  const call = adminCalls(SETTINGS, fake.http, tokenSource(SETTINGS, fake.http));
  return { call, asked: () => fake.asked.slice(1) };
}

describe('findAccount', () => {
  it('asks for the exact address, encoded', async () => {
    const w = world(ok([]));

    await findAccount(w.call, 'ada+lms@example.org');

    expect(w.asked()).toMatchObject([
      { method: 'GET', url: `${ADMIN}/users?email=ada%2Blms%40example.org&exact=true` },
    ]);
  });

  it('finds the account with that address', async () => {
    expect(await findAccount(world(ok([ADA])).call, EMAIL)).toEqual({
      id: 'u-ada',
      email: 'ada@example.org',
      directory: false,
    });
  });

  it('finds nobody when the server knows no such address', async () => {
    expect(await findAccount(world(ok([])).call, EMAIL)).toBeUndefined();
  });

  // Without `exact` the server matches any address that holds the text asked for.
  it.each([
    ['one that starts with it', 'ada@example.org.uk'],
    ['one that ends with it', 'nada@example.org'],
    ['one that holds it', 'x-ada@example.organic'],
    ['none at all', undefined],
    ['one that is not text', 7],
  ])('never takes an account whose address is %s', async (_what, email) => {
    const other = { id: 'u-other', username: 'other', email };

    expect(await findAccount(world(ok([other])).call, EMAIL)).toBeUndefined();
  });

  it('picks the exact one out of an answer that holds near ones too', async () => {
    const near = { id: 'u-near', email: 'ada@example.org.uk' };

    expect((await findAccount(world(ok([near, ADA])).call, EMAIL))?.id).toBe('u-ada');
  });

  it.each([
    ['Ada@Example.ORG', 'ada@example.org'],
    ['ada@example.org', 'Ada@Example.ORG'],
  ])('reads %s and %s as one address', async (asked, stored) => {
    const w = world(ok([{ ...ADA, email: stored }]));

    expect((await findAccount(w.call, asked))?.id).toBe('u-ada');
  });

  it('says when the account comes from a directory', async () => {
    const synced = { ...ADA, federationLink: 'ldap-1' };

    expect(await findAccount(world(ok([synced])).call, EMAIL)).toEqual({
      id: 'u-ada',
      email: 'ada@example.org',
      directory: true,
    });
  });

  it('refuses to choose between two accounts with one address', async () => {
    const twin = { ...ADA, id: 'u-twin' };

    const fault = await faultOf(findAccount(world(ok([ADA, twin])).call, EMAIL));

    expect(fault.reason).toBe('ambiguous');
  });

  it.each([
    ['an object', { users: [ADA] }],
    ['nothing', undefined],
    ['text', 'ok'],
    ['a list of things that are not accounts', [null, 'ada', 7]],
    ['the account without an id', [{ email: EMAIL }]],
    ['the account with an id that is not text', [{ id: 7, email: EMAIL }]],
  ])('is a fault when the answer is %s', async (_what, body) => {
    const fault = await faultOf(findAccount(world(ok(body)).call, EMAIL));

    expect(fault).toMatchObject({ reason: 'unreadable', step: 'lookup' });
  });

  it.each([403, 404, 500, 503])('is a fault when the server answers %i', async (status) => {
    const fault = await faultOf(findAccount(world(ok(undefined, status)).call, EMAIL));

    expect(fault).toMatchObject({ reason: 'status', step: 'lookup', status });
  });
});

describe('createAccount', () => {
  it('makes an account that is on, verified, has no password and asks for a name', async () => {
    const location = ADMIN + '/users/' + ADA.id;
    const w = world({ ...ok(undefined, 201), location });

    expect(await createAccount(w.call, EMAIL)).toEqual({ outcome: 'created', location });
    expect(w.asked()).toMatchObject([{ method: 'POST', url: `${ADMIN}/users` }]);
    expect(JSON.parse(w.asked()[0].body ?? '')).toEqual({
      username: EMAIL,
      email: EMAIL,
      emailVerified: true,
      enabled: true,
      requiredActions: ['UPDATE_PROFILE'],
    });
  });

  it('asks with the name filled in that the LMS has already', async () => {
    const w = world(ok(undefined, 201));
    const knownAs = { firstName: 'Asha', lastName: 'Rao' };

    await createAccount(w.call, EMAIL, { knownAs });
    expect(JSON.parse(w.asked()[0].body ?? '')).toMatchObject({
      ...knownAs,
      requiredActions: ['UPDATE_PROFILE'],
    });
  });

  it('does not ask for a name it was given', async () => {
    const w = world(ok(undefined, 201));
    const name = { firstName: 'Asha', lastName: 'Rao' };

    expect(await createAccount(w.call, EMAIL, { name })).toEqual({ outcome: 'created' });
    const body: unknown = JSON.parse(w.asked()[0].body ?? '');
    expect(body).toMatchObject(name);
    expect(body).not.toHaveProperty('requiredActions');
  });

  it.each(["o'neil", 'a&b', 'a/b', '!#$%*=?^`{|}~'])(
    'gives %s a username the server takes, and keeps the address',
    async (name) => {
      const email = `${name}@example.org`;
      const w = world(ok(undefined, 201));

      await createAccount(w.call, email);

      const body = JSON.parse(w.asked()[0].body ?? '') as { username: string; email: string };
      expect(body.email).toBe(email);
      expect(body.username).toMatch(/^[\w.]+\.[0-9a-f]{12}@example\.org$/);
    },
  );

  it('gives two addresses that differ only in such a character two usernames', async () => {
    const usernames = ["o'neil", 'o&neil', 'o_neil', 'o+neil'].map(async (name) => {
      const w = world(ok(undefined, 201));
      await createAccount(w.call, `${name}@example.org`);
      return (JSON.parse(w.asked()[0].body ?? '') as { username: string }).username;
    });

    const given = await Promise.all(usernames);

    expect(new Set(given).size).toBe(4);
    expect(given.slice(2)).toEqual(['o_neil@example.org', 'o+neil@example.org']);
  });

  it('reads a clash as an account that is there already', async () => {
    const clash = {
      ...ok({ errorMessage: 'User exists with same email' }, 409),
      location: ADMIN + '/users/' + ADA.id,
    };

    expect(await createAccount(world(clash).call, EMAIL)).toEqual({ outcome: 'exists' });
  });

  it.each([400, 403, 500])('is a fault when the server answers %i', async (status) => {
    const fault = await faultOf(createAccount(world(ok(undefined, status)).call, EMAIL));

    expect(fault).toMatchObject({ reason: 'status', step: 'create', status });
  });
});

describe('hasWayIn', () => {
  const account = { id: 'u ada/1', directory: false };
  const path = `${ADMIN}/users/u%20ada%2F1`;

  it('has none for an account with no credential and no outside sign-in', async () => {
    const w = world(ok([]), ok([]));

    expect(await hasWayIn(w.call, account)).toBe(false);
    expect(w.asked().map((request) => request.url)).toEqual([
      `${path}/credentials`,
      `${path}/federated-identity`,
    ]);
  });

  it.each([
    ['a password', [{ id: 'c1', type: 'password' }]],
    ['a one-time code only', [{ id: 'c2', type: 'otp' }]],
  ])('has one for an account with %s', async (_what, credentials) => {
    const w = world(ok(credentials));

    expect(await hasWayIn(w.call, account)).toBe(true);
    expect(w.asked()).toHaveLength(1);
  });

  it('has one for an account that signs in through another provider', async () => {
    const w = world(ok([]), ok([{ identityProvider: 'school', userId: 'x' }]));

    expect(await hasWayIn(w.call, account)).toBe(true);
  });

  it('has one for an account from a directory, without asking', async () => {
    const w = world();

    expect(await hasWayIn(w.call, { id: 'u-ada', directory: true })).toBe(true);
    expect(w.asked()).toEqual([]);
  });

  it.each([
    ['credentials', [ok({ credentials: [] })]],
    ['credentials', [ok(undefined, 403)]],
    ['links', [ok([]), ok('none')]],
    ['links', [ok([]), ok(undefined, 500)]],
  ])('is a fault when the answer about %s cannot be used', async (step, answers) => {
    const fault = await faultOf(hasWayIn(world(...answers).call, account));

    expect(fault.step).toBe(step);
  });
});

describe('setPassword', () => {
  const PASSWORD = 'correct horse battery';

  it('sets a password that is not temporary', async () => {
    const w = world(ok(undefined, 204));

    expect(await setPassword(w.call, 'u ada', PASSWORD)).toEqual({ ok: true });
    expect(w.asked()).toMatchObject([
      { method: 'PUT', url: `${ADMIN}/users/u%20ada/reset-password` },
    ]);
    expect(JSON.parse(w.asked()[0].body ?? '')).toEqual({
      type: 'password',
      value: PASSWORD,
      temporary: false,
    });
  });

  it.each([
    [
      {
        error: 'invalidPasswordMinLengthMessage',
        error_description: 'Invalid password: minimum length 12.',
      },
      'Invalid password: minimum length 12.',
    ],
    [
      { errorMessage: 'Invalid password: must contain at least 1 numerical digits.' },
      'Invalid password: must contain at least 1 numerical digits.',
    ],
    [{ error: 'invalidPasswordHistoryMessage' }, undefined],
    [undefined, undefined],
    [{ error_description: 7 }, undefined],
    [{ error_description: '   ' }, undefined],
  ])(
    'is refused when the server’s rules say no (%o), with the rule it names',
    async (body, rule) => {
      const w = world(ok(body, 400));

      expect(await setPassword(w.call, 'u-ada', PASSWORD)).toEqual({ ok: false, rule });
    },
  );

  it.each([403, 404, 500])('is a fault when the server answers %i', async (status) => {
    const fault = await faultOf(setPassword(world(ok(undefined, status)).call, 'u-ada', PASSWORD));

    expect(fault).toMatchObject({ reason: 'status', step: 'password', status });
  });
});
