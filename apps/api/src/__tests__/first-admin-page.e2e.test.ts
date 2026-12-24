import { type Express } from 'express';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SAMPLE_ORGANISATION_ID, schema } from '@open-lms/db';
import { openTestDb, seedOrganisation, seedPerson, type OpenTestDb } from '@open-lms/db/testing';
import { createApp } from '../app.js';
import { createAuthenticate } from '../auth/authenticate.js';
import { loadPrincipal } from '../auth/principal.js';
import { createTokenVerifier } from '../auth/token.js';
import { startFirstAdminPage } from '../first-admin-page.js';
import { type LogEntry } from '../http/request-context.js';
import { noAccounts } from '../invites/accounts.js';
import { startInvites } from '../invites/start.js';
import { readyCourse } from '../sample-courses/__tests__/ready-course.js';
import { startFakeKeycloak, type FakeKeycloak } from '../sign-in-accounts/__tests__/fake-server.js';
import { AUDIENCE, ISSUER, startIdentityProvider } from './identity-provider.js';

const PASSWORD = 'correct horse battery';
const ADA = {
  firstName: 'Ada',
  lastName: 'Alder',
  email: 'ada@example.test',
  password: PASSWORD,
};
const HOURS = 60 * 60_000;

// The whole app over the real tables, with a sign-in server on this machine.
describe('the page that lets the first visitor create the admin account', () => {
  let keycloak: FakeKeycloak;
  let t: OpenTestDb;
  let server: Express;
  let logged: LogEntry[];

  const start = (env: Record<string, string> = {}): Express => {
    const log = (entry: LogEntry) => void logged.push(entry);
    const { accounts } = startInvites(
      {
        NODE_ENV: 'test',
        OIDC_ISSUER: ISSUER,
        SIGN_IN_ACCOUNTS_URL: keycloak.settings.baseUrl,
        SIGN_IN_ACCOUNTS_CLIENT_ID: keycloak.settings.clientId,
        SIGN_IN_ACCOUNTS_CLIENT_SECRET: keycloak.settings.clientSecret,
      },
      log,
    );
    const page = startFirstAdminPage({ FIRST_ADMIN_PAGE: 'true', ...env }, accounts, log);
    return createApp({
      db: t.db,
      firstAdminPage: page,
      sampleCourses: [readyCourse('Fire')],
    });
  };
  const state = async (of = server) => (await request(of).get('/first-admin')).body.state;
  const create = (body: object = ADA, of = server) => request(of).post('/first-admin').send(body);
  const people = () => t.db.select().from(schema.users);
  const roles = () => t.db.select().from(schema.roleAssignments);

  beforeEach(async () => {
    vi.stubEnv('REQUIRE_ADMIN_MFA', 'false');
    keycloak = await startFakeKeycloak();
    t = await openTestDb();
    logged = [];
    server = start();
  });

  afterEach(async () => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    await keycloak.close();
    await t.close();
  });

  it('makes one IT admin with the name and password they typed, then closes for good', async () => {
    expect(await state()).toBe('open');

    const res = await create({ ...ADA, email: ' Ada@Example.test ' });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ state: 'done' });
    expect(await people()).toMatchObject([{ email: 'ada@example.test', status: 'invited' }]);
    expect(await roles()).toMatchObject([{ role: 'it_admin', orgUnitId: null }]);
    expect(await t.db.select().from(schema.courses)).toMatchObject([
      { organisationId: (await people())[0].organisationId, title: 'Fire' },
    ]);
    expect(keycloak.userOf('ada@example.test')?.credentials).toEqual([
      { type: 'password', value: PASSWORD, temporary: false },
    ]);
    expect(await state()).toBe('done');
    // A restart must not open it again, even before the admin has signed in.
    expect(await state(start())).toBe('done');
    const second = await create({ ...ADA, email: 'mallory@example.test' }, start());
    expect(second.status).toBe(409);
    expect(await people()).toHaveLength(1);
    expect(keycloak.userOf('mallory@example.test')).toBeUndefined();
  });

  it('gives an account that can be signed in to as the IT admin', async () => {
    await create();
    const idp = await startIdentityProvider();
    const verify = createTokenVerifier({
      issuer: ISSUER,
      jwksUrl: idp.jwksUrl,
      audience: AUDIENCE,
    });
    const authenticate = createAuthenticate(verify, (claims) => loadPrincipal(t.db, claims));
    const token = await idp.token({ sub: 'ada-subject', email: ADA.email });

    const me = await request(createApp({ db: t.db, authenticate }))
      .get('/me')
      .set({ authorization: `Bearer ${token}` });
    await idp.close();

    expect(me.status).toBe(200);
    expect(me.body.roles).toEqual(['it_admin']);
    expect(await state(start())).toBe('done');
  });

  it('gives the sign-in role for a one-time code when admins need one', async () => {
    vi.stubEnv('REQUIRE_ADMIN_MFA', 'true');
    expect((await create()).status).toBe(200);
    expect(keycloak.userOf(ADA.email)?.roles).toContain('lms-admin');
  });

  it('stays open after a password the sign-in server refuses, also for another address', async () => {
    keycloak.rules.minLength = 12;
    const refused = await create({ ...ADA, password: 'tooshort' });
    expect(refused.status).toBe(400);
    expect(refused.body.error.details).toMatchObject([{ path: 'body.password' }]);
    expect(await state()).toBe('open');

    expect((await create({ ...ADA, email: 'ada.alder@example.test' })).status).toBe(200);
    expect(await people()).toMatchObject([{ email: 'ada.alder@example.test' }]);
    expect(await roles()).toHaveLength(1);
  });

  it('never makes someone admin whose account can be signed in to already', async () => {
    const other = start();
    await create(ADA, other);
    await t.db.delete(schema.users);

    const res = await create();

    expect(res.status).toBe(409);
    expect(await people()).toEqual([]);
  });

  it('lets only one of two visitors at the same moment in', async () => {
    const answers = await Promise.all([create(), create({ ...ADA, email: 'bo@example.test' })]);
    expect(answers.map(({ status }) => status).sort()).not.toEqual([200, 200]);
    expect(answers.filter(({ status }) => status === 200)).toHaveLength(1);
    expect(await roles()).toHaveLength(1);
  });

  it('closes a few hours after the start, until the API is started again', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 5 * HOURS });
    expect(await state()).toBe('closed');
    expect((await create()).status).toBe(409);
    expect(await people()).toEqual([]);
    expect(await state(start())).toBe('open');
  });

  it.each([
    ['someone was added by hand', async () => seedPerson(t.db, await seedOrganisation(t.db))],
    [
      'setup was finished',
      async () =>
        t.db.insert(schema.organisationSetups).values({
          organisationId: await seedOrganisation(t.db),
        }),
    ],
  ])('is done on an install where %s', async (_what, seed) => {
    await seed();
    expect(await state()).toBe('done');
    expect((await create()).status).toBe(409);
    expect(keycloak.users).toEqual([]);
  });

  it('does not count the sample organisation', async () => {
    await t.db.insert(schema.organisations).values({ id: SAMPLE_ORGANISATION_ID, name: 'Sample' });
    await seedPerson(t.db, SAMPLE_ORGANISATION_ID);
    expect(await state()).toBe('open');
  });

  it('asks to try again while the sign-in server is not up, and then goes on', async () => {
    keycloak.failing.status = 503;
    const res = await create();
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('auth_unavailable');
    keycloak.failing.status = undefined;
    expect((await create()).status).toBe(200);
  });

  it.each([
    { ...ADA, password: 'short' },
    { ...ADA, email: 'ada' },
    { ...ADA, firstName: '  ' },
    { ...ADA, lastName: undefined },
    { ...ADA, role: 'it_admin' },
  ])('refuses input that is not valid: %j', async (body) => {
    expect((await create(body)).status).toBe(400);
    expect(await people()).toEqual([]);
  });

  it('stops counting tries as free after a while', async () => {
    keycloak.rules.minLength = 100;
    let last = 0;
    for (let i = 0; i < 21; i += 1) {
      last = (await create()).status;
    }
    expect(last).toBe(429);
  });

  describe('on an install that prints a link with a code', () => {
    const CODE = ['harbour', 'link', '4f2a91c7'].join('-');
    const withCode = () => start({ FIRST_ADMIN_CODE: ` ${CODE} ` });

    it('makes the account only for who has the link', async () => {
      const own = withCode();
      for (const body of [ADA, { ...ADA, code: '' }, { ...ADA, code: `${CODE}x` }]) {
        const res = await create(body, own);
        expect([res.status, res.body.error.code]).toEqual([403, 'forbidden']);
      }
      expect(await people()).toEqual([]);
      expect(keycloak.users).toEqual([]);
      expect((await create({ ...ADA, code: CODE }, own)).status).toBe(200);
    });

    it('lets nobody without the link use up the tries', async () => {
      const own = withCode();
      for (let i = 0; i < 21; i += 1) {
        await create(ADA, own);
      }
      expect((await create({ ...ADA, code: CODE }, own)).status).toBe(200);
    });

    it('keeps the code out of the log', async () => {
      await create({ ...ADA, code: CODE }, withCode());
      expect(logged.map(({ msg }) => msg)).toContain(
        'FIRST_ADMIN_PAGE: whoever has the link of this install can create the admin account',
      );
      expect(JSON.stringify(logged)).not.toContain(CODE);
    });

    it('does not start with a code that is easy to guess', () => {
      expect(() => start({ FIRST_ADMIN_CODE: 'short' })).toThrow(/FIRST_ADMIN_CODE needs 16 to/);
    });
  });

  it('takes no notice of a code on an install without one', async () => {
    expect((await create({ ...ADA, code: 'left over' })).status).toBe(200);
  });

  it('keeps the password and the address out of the log', async () => {
    await create();
    expect(logged.map(({ msg }) => msg)).toContain(
      'FIRST_ADMIN_PAGE: the first visitor can create the admin account',
    );
    expect(JSON.stringify(logged)).not.toMatch(/correct horse|ada@/);
  });

  it.each([
    [{ FIRST_ADMIN_PAGE: 'false' }, undefined],
    [{ BOOTSTRAP_ADMIN_EMAIL: 'owner@example.test' }, 'BOOTSTRAP_ADMIN_EMAIL'],
  ])('is not there with %j', async (env, said) => {
    logged = [];
    expect((await request(start(env)).get('/first-admin')).status).toBe(404);
    const warned = logged.filter(({ level }) => level === 'warn');
    expect(warned).toHaveLength(said ? 1 : 0);
    expect(JSON.stringify(warned)).toContain(said ?? '');
  });

  it('is not there on an install that makes no sign-in accounts', () => {
    const page = startFirstAdminPage({ FIRST_ADMIN_PAGE: 'true' }, noAccounts, (entry) => {
      logged.push(entry);
    });
    expect(page).toBeUndefined();
    expect(logged.at(-1)).toMatchObject({ level: 'warn' });
  });
});
