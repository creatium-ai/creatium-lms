import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { CHANGE_CUT_OFF, ErrorBody, MySignIn } from '@open-lms/contracts';
import { linkGoogle, schema } from '@open-lms/db';
import { openTestDb, seedOrganisation, type OpenTestDb } from '@open-lms/db/testing';
import { loggedApp } from '../../__tests__/logged-app.js';
import { auditAbout } from '../../__tests__/people.js';
import { startSignIn, type SignIn } from '../../__tests__/sign-in.js';
import { logTo } from '../../http/request-context.js';
import { sendWaiting } from '../../mail-queue/send.js';
import { queueMail } from '../../mail-queue/writers.js';
import { fakeMailer } from '../../mail/mailer.js';
import {
  startFakeKeycloak,
  type FakeKeycloak,
  type FakeUser,
} from '../../sign-in-accounts/__tests__/fake-server.js';
import { AccountsFault } from '../../sign-in-accounts/fault.js';
import { fetchHttp, type HttpRequest } from '../../sign-in-accounts/http.js';
import { keycloakAccounts } from '../../sign-in-accounts/keycloak.js';

const MARK = 'lms-signs-in-by-code';
const PASSWORD = 'a sample passphrase';
const OLD = { type: 'password', value: 'the old one', temporary: false };
const CUT_OFF_MESSAGE = 'The change was cut off. It may have been made.';
const LONG_AGO = Date.now() - 30 * 86_400_000;
const otp = (createdDate = LONG_AGO) => ({
  type: 'otp',
  value: 'secret',
  temporary: false,
  id: 'otp-1',
  createdDate,
});

let t: OpenTestDb;
let signIn: SignIn;
let org: string;
let keycloak: FakeKeycloak;
let mailer = fakeMailer();
let world: ReturnType<typeof loggedApp>;

beforeAll(async () => {
  t = await openTestDb();
  signIn = await startSignIn(t.db);
  org = await seedOrganisation(t.db);
  await t.db
    .update(schema.organisations)
    .set({ name: 'North' })
    .where(eq(schema.organisations.id, org));
  keycloak = await startFakeKeycloak();
});
afterAll(async () => {
  await keycloak.close();
  await signIn.idp.close();
  await t.close();
});
beforeEach(async () => {
  await t.db.delete(schema.mailQueue);
  vi.stubEnv('REQUIRE_ADMIN_MFA', undefined);
  keycloak.failing = {};
  keycloak.rules.minLength = 0;
  mailer = fakeMailer();
  world = appWith();
});
afterEach(() => vi.unstubAllEnvs());

function appWith(own = true, http = fetchHttp()) {
  const accounts = keycloakAccounts(keycloak.settings, { http, log: () => undefined });
  return loggedApp({
    db: t.db,
    authenticate: signIn.authenticate,
    invites: { mailer, ...(own ? { accounts } : {}) },
  });
}

/** The sign-in server does this one thing, and answers nothing useful from then on. */
function failsAfter(isLast: (asked: HttpRequest) => boolean) {
  const send = fetchHttp();
  return appWith(true, async (asked) => {
    const answer = await send(asked);
    if (isLast(asked)) {
      keycloak.failing = { status: 500 };
    }
    return answer;
  });
}

const isPasswordSave = ({ url }: HttpRequest) => url.endsWith('/reset-password');

/** The sign-in server does this one thing, and its answer never arrives. */
function cutOffAt(isLast: (asked: HttpRequest) => boolean) {
  const send = fetchHttp();
  return appWith(true, async (asked) => {
    const answer = await send(asked);
    if (isLast(asked)) {
      throw new AccountsFault('timeout');
    }
    return answer;
  });
}

/** Someone who signed in `ago` seconds ago, with an account at the sign-in server. */
async function someone(
  facts: Partial<FakeUser> = {},
  { ago = 10, amr = ['pwd'], role = 'it_admin' } = {},
) {
  const { userId } = await signIn.caller(org, role);
  const id = `subject-${userId}`;
  const account: FakeUser = {
    id,
    username: id,
    email: `${userId}@example.test`,
    emailVerified: true,
    enabled: true,
    credentials: [OLD],
    links: [],
    roles: [],
    ...facts,
  };
  keycloak.users.push(account);
  const tokenAt = (seconds: number) =>
    signIn.idp.token({ sub: id, amr, auth_time: Math.floor(Date.now() / 1000) - seconds });
  return { userId, account, token: await tokenAt(ago), tokenAt };
}

const ask = (method: 'get' | 'put' | 'delete', path: string, token: string) =>
  request(world.app)[method](path).set('authorization', `Bearer ${token}`);
const read = async (token: string) => MySignIn.parse((await ask('get', '/me/sign-in', token)).body);
const save = (token: string, password: unknown = PASSWORD) =>
  ask('put', '/me/password', token).send({ password });
const turnOff = (token: string) => ask('delete', '/me/two-step', token);
const codeOf = (body: unknown) => ErrorBody.parse(body).error.code;
const detailsOf = (body: unknown) => ErrorBody.parse(body).error.details;
const actions = async (userId: string) => (await auditAbout(t, userId)).map((row) => row.action);
const subjects = async () => {
  expect(mailer.sent).toEqual([]);
  const queue = {
    db: t.db,
    log: logTo(world.logger),
    ...queueMail(mailer, 'https://learn.example.test'),
  };
  await sendWaiting(queue, new AbortController().signal);
  return mailer.sent.map((mail) => mail.subject);
};

describe('a person’s own password', () => {
  it('is created by someone who signs in by code, who then has both ways', async () => {
    const me = await someone({ credentials: [], roles: [MARK] });
    expect((await read(me.token)).password).toEqual({ set: false, canChange: true });

    const res = await save(me.token);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ password: { set: true, canChange: true }, fresh: true });
    expect(me.account.credentials).toEqual([{ ...OLD, value: PASSWORD }]);
    expect(me.account.roles).toEqual([MARK]);
    expect(await actions(me.userId)).toEqual(['person.password_created']);
    expect(await subjects()).toEqual([
      'A password was added to your account for the North learning platform',
    ]);
  });

  it('is changed, recorded and mailed to its owner, and kept out of the log and the mail', async () => {
    const me = await someone();
    const other = await someone();

    expect((await save(me.token)).status).toBe(200);

    expect(me.account.credentials).toEqual([{ ...OLD, value: PASSWORD }]);
    expect(other.account.credentials).toEqual([OLD]);
    expect(await actions(me.userId)).toEqual(['person.password_changed']);
    expect(await subjects()).toEqual(['Your password was changed for the North learning platform']);
    expect(mailer.sent).toMatchObject([{ automatic: true }]);
    expect(JSON.stringify(world.lines())).not.toContain('@');
    for (const written of [mailer.sent, world.lines(), await auditAbout(t, me.userId)]) {
      expect(JSON.stringify(written)).not.toContain(PASSWORD);
    }
  });

  it.each([
    ['five minutes old', 300],
    ['from the future', -60],
  ])('needs a new sign-in when the last one is %s', async (_what, ago) => {
    const me = await someone({}, { ago });
    expect((await read(me.token)).fresh).toBe(false);
    const res = await save(me.token);
    expect([res.status, codeOf(res.body)]).toEqual([403, 'sign_in_again']);
    expect(me.account.credentials).toEqual([OLD]);
    expect(await actions(me.userId)).toEqual([]);
    expect(await subjects()).toEqual([]);
    expect((await save(await me.tokenAt(1))).status).toBe(200);
  });

  it('counts a token that does not say when as old', async () => {
    const me = await someone();
    const token = await signIn.idp.token({ sub: me.account.id });
    expect(codeOf((await save(token)).body)).toBe('sign_in_again');
  });

  it('is refused with a sign-in from before the authenticator was set up', async () => {
    const me = await someone({ credentials: [OLD, otp(Date.now() - 5000)] }, { ago: 60 });
    expect(codeOf((await save(me.token)).body)).toBe('sign_in_again');
    expect((await save(await me.tokenAt(1))).status).toBe(200);
  });

  it.each([
    ['a school signs in too', { links: [{ identityProvider: 'school' }] }],
    ['a directory keeps', { federationLink: 'ldap-1' }],
    ['has neither a password nor the mark', { credentials: [] }],
  ])('cannot be set on an account that %s', async (_what, facts) => {
    const me = await someone(facts);
    expect((await read(me.token)).password.canChange).toBe(false);
    const res = await save(me.token);
    expect([res.status, codeOf(res.body)]).toEqual([409, 'conflict']);
    expect(keycloak.requests.at(-1)).not.toMatch(/reset-password$/);
  });

  it('answers a refused password under its own field, with nothing recorded or mailed', async () => {
    keycloak.rules.minLength = 40;
    const me = await someone();
    const res = await save(me.token);
    expect(res.status).toBe(400);
    expect(ErrorBody.parse(res.body).error.details).toEqual([
      { path: 'body.password', message: 'Invalid password: minimum length 40.' },
    ]);
    expect(await actions(me.userId)).toEqual([]);
    expect(await subjects()).toEqual([]);
    expect((await save(me.token, 'short')).status).toBe(400);
  });

  it('stops after five changes in a quarter of an hour, for that person only', async () => {
    const me = await someone();
    for (let i = 0; i < 5; i++) {
      expect((await save(me.token)).status).toBe(200);
    }
    expect(codeOf((await save(me.token)).body)).toBe('too_many_requests');
    expect((await save((await someone()).token)).status).toBe(200);
  });

  it('says so when the sign-in server is down, and records nothing', async () => {
    const me = await someone();
    keycloak.failing = { status: 500 };
    expect((await ask('get', '/me/sign-in', me.token)).status).toBe(503);
    expect(codeOf((await save(me.token)).body)).toBe('auth_unavailable');
    expect(await actions(me.userId)).toEqual([]);
  });

  it.each([
    ['created', { credentials: [], roles: [MARK] }],
    ['changed', {}],
  ])('is saved when it was %s and the sign-in server fails after that', async (done, facts) => {
    world = failsAfter(isPasswordSave);
    const me = await someone(facts);

    const res = await save(me.token);

    expect([res.status, res.body]).toEqual([
      200,
      { password: { set: true, canChange: true }, fresh: true },
    ]);
    expect(me.account.credentials).toEqual([{ ...OLD, value: PASSWORD }]);
    expect(await actions(me.userId)).toEqual([`person.password_${done}`]);
    expect(await subjects()).toHaveLength(1);
  });

  it('says it was cut off, and no more, when the save got no answer', async () => {
    world = cutOffAt(isPasswordSave);
    const me = await someone();

    const res = await save(me.token);

    expect([res.status, codeOf(res.body)]).toEqual([503, 'auth_unavailable']);
    expect(detailsOf(res.body)).toEqual([{ path: CHANGE_CUT_OFF, message: CUT_OFF_MESSAGE }]);
    expect(me.account.credentials).toEqual([{ ...OLD, value: PASSWORD }]);
    expect(world.lines()).toContainEqual(expect.objectContaining({ cutOff: true }));
    const written = JSON.stringify([res.body, world.lines()]);
    for (const secret of [PASSWORD, me.account.email, me.account.id]) {
      expect(written).not.toContain(secret);
    }
  });

  it('answers the same whoever is cut off', async () => {
    world = cutOffAt(isPasswordSave);
    const answers = [];
    for (const facts of [{}, { credentials: [], roles: [MARK] }]) {
      const { body } = await save((await someone(facts)).token);
      answers.push({ ...ErrorBody.parse(body).error, requestId: '' });
    }
    expect(answers[1]).toEqual(answers[0]);
  });

  it.each([
    [500, true],
    [404, false],
  ])('after a %i to the save itself, says it was cut off: %s', async (status, isCutOff) => {
    const send = fetchHttp();
    world = appWith(true, (asked) =>
      isPasswordSave(asked) ? Promise.resolve({ status, body: undefined }) : send(asked),
    );
    const { body } = await save((await someone()).token);
    expect([codeOf(body), detailsOf(body) !== undefined]).toEqual(['auth_unavailable', isCutOff]);
  });

  it.each([
    ['a server that was silent before it', undefined, 503],
    ['someone who is not signed in', '', 401],
  ])('does not speak of a change to %s', async (_who, noToken, status) => {
    world = cutOffAt(({ method }) => method === 'GET');
    const { body, status: answered } = await save(noToken ?? (await someone()).token);
    expect([answered, detailsOf(body)]).toEqual([status, undefined]);
  });

  it('needs a sign-in, and takes nobody else’s id', async () => {
    expect((await request(world.app).put('/me/password').send({ password: PASSWORD })).status).toBe(
      401,
    );
    const me = await someone();
    const res = await ask('put', '/me/password', me.token).send({
      password: PASSWORD,
      userId: 'someone-else',
    });
    expect([200, 400]).toContain(res.status);
  });

  it('offers nothing where accounts are kept elsewhere', async () => {
    world = appWith(false);
    const me = await someone();
    expect((await read(me.token)).password).toEqual({ set: null, canChange: false });
    vi.stubEnv('REQUIRE_ADMIN_MFA', 'true');
    expect((await read(me.token)).twoStep).toEqual({
      on: null,
      canTurnOn: false,
      canTurnOff: false,
    });
    expect((await save(me.token)).status).toBe(409);
  });
});

describe('an install that asks nobody for a code', () => {
  const NOTHING_ON = { password: { set: true, canChange: true }, fresh: true };

  it.each([undefined, '', 'false'])('offers no authenticator with %j', async (value) => {
    vi.stubEnv('REQUIRE_ADMIN_MFA', value);
    const me = await someone({ roles: ['lms-admin'] });
    expect(await read(me.token)).toEqual(NOTHING_ON);
    expect((await turnOff(me.token)).status).toBe(409);
    expect((await ask('put', '/me/two-step', me.token)).status).toBe(409);
  });

  it('lets an admin take one from before off, and says nothing until then', async () => {
    const credentials = [OLD, otp(Date.now() - 60_000)];
    const me = await someone({ credentials, roles: ['lms-admin'] });
    expect((await read(me.token)).twoStep).toEqual({
      on: true,
      canTurnOn: false,
      canTurnOff: true,
      asked: false,
    });
    expect((await ask('put', '/me/two-step', me.token)).status).toBe(409);
    expect(me.account).toMatchObject({ credentials, roles: ['lms-admin'] });
    expect(await subjects()).toEqual([]);

    const res = await turnOff(me.token);

    expect([res.status, res.body]).toEqual([200, NOTHING_ON]);
    expect(me.account).toMatchObject({ credentials: [OLD], roles: [] });
    expect(await actions(me.userId)).toEqual(['person.two_step_off']);
    expect(await subjects()).toEqual(['Two-step sign-in is off for the North learning platform']);
  });

  it('asks for a fresh sign-in first, and leaves an account kept elsewhere alone', async () => {
    const credentials = [OLD, otp()];
    const late = await someone({ credentials }, { ago: 600 });
    expect(codeOf((await turnOff(late.token)).body)).toBe('sign_in_again');
    const school = await someone({ credentials, links: [{ identityProvider: 'school' }] });
    expect(await read(school.token)).not.toHaveProperty('twoStep');
    expect((await turnOff(school.token)).status).toBe(409);
    expect(school.account.credentials).toHaveLength(2);
  });
});

describe('two-step sign-in, where the install requires it of every admin', () => {
  beforeEach(() => vi.stubEnv('REQUIRE_ADMIN_MFA', 'true'));

  it('is off, and can be turned on, until the person sets it up', async () => {
    const me = await someone();
    expect((await read(me.token)).twoStep).toEqual({
      on: false,
      canTurnOn: true,
      canTurnOff: false,
    });
    expect((await turnOff(me.token)).status).toBe(409);
  });

  it('is recorded and mailed once when a new authenticator is first seen', async () => {
    const me = await someone({ credentials: [OLD, otp(Date.now() - 60_000)] });
    const all = await Promise.all([read(me.token), read(me.token), read(me.token)]);
    expect(all.map((state) => state.twoStep?.on)).toEqual([true, true, true]);
    await read(me.token);
    expect(await actions(me.userId)).toEqual(['person.two_step_on']);
    expect(await subjects()).toEqual(['Two-step sign-in is on for the North learning platform']);
  });

  it('says nothing about one that was there long before', async () => {
    const me = await someone({ credentials: [OLD, otp()] });
    expect((await read(me.token)).twoStep?.on).toBe(true);
    expect(await actions(me.userId)).toEqual([]);
    expect(await subjects()).toEqual([]);
  });

  it('is turned off by its owner soon after signing in, with a record and a mail', async () => {
    const me = await someone(
      { credentials: [OLD, otp()], roles: ['lms-admin'] },
      { role: 'manager' },
    );
    const res = await turnOff(me.token);
    expect(res.status).toBe(200);
    expect(res.body.twoStep).toEqual({ on: false, canTurnOn: true, canTurnOff: false });
    expect(me.account).toMatchObject({ credentials: [OLD], roles: [] });
    expect(await actions(me.userId)).toEqual(['person.two_step_off']);
    expect(await subjects()).toEqual(['Two-step sign-in is off for the North learning platform']);
  });

  it('is off when the sign-in server fails after the authenticator went', async () => {
    world = failsAfter(({ method, url }) => method === 'DELETE' && url.includes('/credentials/'));
    const me = await someone({ credentials: [OLD, otp()] }, { role: 'manager' });

    const res = await turnOff(me.token);

    expect([res.status, res.body.twoStep]).toEqual([
      200,
      { on: false, canTurnOn: true, canTurnOff: false },
    ]);
    expect(me.account.credentials).toEqual([OLD]);
    expect(await actions(me.userId)).toEqual(['person.two_step_off']);
  });

  it('may be off when the answer to turning it off never came', async () => {
    world = cutOffAt(({ method, url }) => method === 'DELETE' && url.includes('/credentials/'));
    const me = await someone({ credentials: [OLD, otp()] }, { role: 'manager' });
    const { body } = await turnOff(me.token);
    expect(detailsOf(body)?.map(({ path }) => path)).toEqual([CHANGE_CUT_OFF]);
    expect(me.account.credentials).toEqual([OLD]);
  });

  it('stays on with an old sign-in', async () => {
    const me = await someone({ credentials: [OLD, otp()] }, { ago: 600, role: 'manager' });
    expect(codeOf((await turnOff(me.token)).body)).toBe('sign_in_again');
    expect(me.account.credentials).toHaveLength(2);
  });

  it('cannot be turned off by an admin', async () => {
    const facts = { credentials: [OLD, otp()], roles: ['lms-admin'] };
    const withCode = await someone(facts, { amr: ['pwd', 'otp'] });
    expect((await read(withCode.token)).twoStep).toMatchObject({ on: true, canTurnOff: false });
    expect((await turnOff(withCode.token)).status).toBe(409);

    // A session that never proved the code may not touch the account at all.
    const without = await someone(facts);
    expect((await read(without.token)).fresh).toBe(false);
    expect(codeOf((await save(without.token)).body)).toBe('sign_in_again');
    expect(without.account.credentials).toHaveLength(2);
  });
});

describe('a Google account that opens it', () => {
  const connected = async (facts: Partial<FakeUser> = {}, ago = 10) => {
    const me = await someone(facts, { ago });
    const { id: subject, email } = me.account;
    await linkGoogle(t.db, { googleId: `google-${subject}`, subject, email });
    return me;
  };
  const disconnect = (token: string) => ask('delete', '/me/google', token);

  it('keeps the current Google link when a stale confirmation arrives', async () => {
    const me = await connected({});
    const current = (await read(me.token)).google!;
    const remove = (since: string) =>
      ask('delete', `/me/google?since=${encodeURIComponent(since)}`, me.token);
    const old = new Date(Date.parse(current.since) - 1000).toISOString();
    expect((await remove(old)).status).toBe(409);
    expect((await read(me.token)).google).toEqual(current);
    expect(await actions(me.userId)).toEqual(['person.google_linked']);
    expect((await remove(current.since)).status).toBe(200);
    expect((await read(me.token)).google).toBeUndefined();
  });

  it('is still shown after turning off two-step sign-in', async () => {
    const me = await someone({ credentials: [OLD, otp()] }, { role: 'manager' });
    const { id: subject, email } = me.account;
    await linkGoogle(t.db, { googleId: `google-${subject}`, subject, email });
    const before = (await read(me.token)).google;
    expect(before?.since).toBeTruthy();
    const res = await turnOff(me.token);
    expect(res.status).toBe(200);
    expect(MySignIn.parse(res.body).google).toEqual(before);
  });

  it('is left out of the response after saving a new password', async () => {
    const me = await connected({ credentials: [OLD] });
    expect((await read(me.token)).google?.since).toBeTruthy();
    const res = await save(me.token);
    expect(res.status).toBe(200);
    expect(MySignIn.parse(res.body).google).toBeUndefined();
  });

  it('is shown, and disconnected by the person, with an older sign-in too', async () => {
    const me = await connected({}, 7 * 3600);
    expect((await read(me.token)).google?.since).toBeTruthy();
    const res = await disconnect(me.token);
    expect([res.status, MySignIn.parse(res.body).google]).toEqual([200, undefined]);
    expect((await disconnect(me.token)).status).toBe(200);
    expect((await actions(me.userId)).sort()).toEqual([
      'person.google_linked',
      'person.google_unlinked',
    ]);
    expect(await subjects()).toEqual([
      'Google was disconnected from your account for the North learning platform',
    ]);
    for (const content of [mailer.sent[0].text, mailer.sent[0].html]) {
      expect(content).toContain('“Continue with Google” reconnects your Google account');
    }
  });

  it('returns the other sign-in settings unchanged after disconnecting', async () => {
    const me = await connected({ credentials: [OLD, otp()] });
    const before = await read(me.token);
    expect(before.google).toBeDefined();
    const res = await disconnect(me.token);
    expect(res.status).toBe(200);
    expect(MySignIn.parse(res.body)).toEqual({ ...before, google: undefined });
  });

  it('confirms a disconnect when the sign-in server is unavailable', async () => {
    const me = await connected();
    keycloak.failing = { status: 500 };
    const res = await disconnect(me.token);
    expect(res.status).toBe(200);
    const state = MySignIn.parse(res.body);
    expect(state.google).toBeUndefined();
    expect(state.password).toEqual({ set: null, canChange: false });
    keycloak.failing = {};
    expect((await read(me.token)).google).toBeUndefined();
    expect((await disconnect(me.token)).status).toBe(200);
    expect(await subjects()).toEqual([
      'Google was disconnected from your account for the North learning platform',
    ]);
    expect((await actions(me.userId)).sort()).toEqual([
      'person.google_linked',
      'person.google_unlinked',
    ]);
  });

  it('is only ever the caller’s own', async () => {
    const [me, other] = [await connected(), await connected()];
    await disconnect(me.token);
    expect((await read(other.token)).google).toBeDefined();
  });

  it('is over with a newer password', async () => {
    const me = await connected();
    me.account.credentials = [{ ...OLD, createdDate: Date.now() + 1000 }];
    expect((await read(me.token)).google).toBeUndefined();
  });
});
