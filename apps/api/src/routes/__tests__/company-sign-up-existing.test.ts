import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { CompanySignInPass, CompanySignUpResponse } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { openTestDb, seedOrganisation, seedPerson, type OpenTestDb } from '@open-lms/db/testing';
import { createLogger } from '@open-lms/logger';
import { captureLogs } from '@open-lms/logger/testing';
import { localRequest } from '../../__tests__/local-request.js';
import { createApp } from '../../app.js';
import { fakeMailer } from '../../mail/mailer.js';
import {
  startFakeKeycloak,
  type FakeKeycloak,
  type FakeUser,
} from '../../sign-in-accounts/__tests__/fake-server.js';
import { fetchHttp } from '../../sign-in-accounts/http.js';
import { keycloakAccounts } from '../../sign-in-accounts/keycloak.js';

const START = '/company-sign-up';
const MARK = 'lms-signs-in-by-code';
const password = { type: 'password', value: 'theirs', temporary: false };
const authenticator = { type: 'otp', value: '', temporary: false };
let t: OpenTestDb;
let keycloak: FakeKeycloak;
let mailer = fakeMailer();
let logs = captureLogs();
let email = '';
let serial = 0;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  vi.stubEnv('COMPANY_SIGN_UP', 'true');
  vi.stubEnv('COMPANY_ADDRESSES', 'true');
  serial++;
  email = `kim${serial}@example.test`;
  keycloak = await startFakeKeycloak();
  keycloak.offersCode = true;
  mailer = fakeMailer();
  logs = captureLogs();
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await keycloak.close();
});

function server() {
  const accounts = keycloakAccounts(keycloak.settings, { http: fetchHttp(), log: () => undefined });
  return createApp({
    db: t.db,
    logger: createLogger({ service: 'test', destination: logs.stream }),
    invites: { mailer, accounts, webOrigin: 'https://learn.example.test' },
  });
}

/** Someone with an account on the sign-in server. */
function account(facts: Partial<FakeUser> = {}): FakeUser {
  const user: FakeUser = {
    id: crypto.randomUUID(),
    username: email,
    email,
    emailVerified: true,
    enabled: true,
    credentials: [password],
    links: [],
    roles: ['default-roles-lms'],
    ...facts,
  };
  keycloak.users.push(user);
  return user;
}

const inTheLms = async () => seedPerson(t.db, await seedOrganisation(t.db), { email });

type App = ReturnType<typeof server>;

/** Asks for a code and reads it from the mail. */
async function mailed(app: App, name = 'ash') {
  const before = mailer.sent.length;
  const company = { name: 'Ash', slug: `${name}-${serial}`, email };
  const { body } = await localRequest(app, 'post', START, company);
  await vi.waitFor(() => expect(mailer.sent.length).toBeGreaterThan(before));
  const { id } = CompanySignUpResponse.parse(body);
  expect(body).toEqual({ id });
  return { id, code: /\b\d{6}\b/.exec(mailer.sent[before].text)?.[0] };
}

const type = (app: App, typed: { id: string; code?: string }) =>
  localRequest(app, 'post', `${START}/check`, typed);

async function typedTheCode() {
  const app = server();
  const typed = await mailed(app);
  return { answer: await type(app, typed), check: () => type(app, typed) };
}

const writes = () =>
  keycloak.requests.filter((asked) => !asked.startsWith('GET') && !asked.endsWith('/token'));
const companies = async () => (await t.db.select().from(schema.organisations)).length;

describe('the right code from someone who has an account', () => {
  it.each([
    ['a password', {}],
    ['no password, by code only', { credentials: [], roles: [MARK] }],
    ['an authenticator', { credentials: [password, authenticator] }],
    [
      'the admin role and an authenticator',
      {
        credentials: [password, authenticator],
        roles: ['lms-admin'],
      },
    ],
  ])('signs them in once, with %s, and changes nothing', async (_with, facts) => {
    const { id } = account(facts);
    await inTheLms();
    const before = await companies();
    const kept = structuredClone(keycloak.users);

    const { answer, check } = await typedTheCode();

    expect(answer).toMatchObject({ status: 200, body: { existing: true } });
    const { signInPass } = answer.body as { signInPass: string };
    const [subject] = CompanySignInPass.parse(signInPass).split('.');
    // The sign-in server reads the pass, and then asks for the authenticator as always.
    expect(Buffer.from(subject, 'base64url').toString()).toBe(id);
    expect((await check()).status).toBe(400);
    expect(await companies()).toBe(before);
    expect(keycloak.users).toEqual(kept);
    expect(writes()).toEqual([]);
    const said = JSON.stringify(logs.lines());
    expect(said).toContain(`"signInId":"${id}"`);
    expect(said).not.toContain(signInPass);
    expect(said).not.toContain(email);
  });

  it.each([
    ['is linked to a company or Google', { links: [{ identityProvider: 'company' }] }],
    ['comes from a directory', { federationLink: 'ldap-1' }],
    ['waits for its first password', { credentials: [] }],
  ])('leads to the usual sign-in when the account %s', async (_why, facts) => {
    account(facts);
    await inTheLms();
    const { answer } = await typedTheCode();
    expect(answer).toMatchObject({ status: 200, body: { existing: true } });
    expect(answer.body).toEqual({ existing: true });
    expect(writes()).toEqual([]);
  });

  it('asks an admin for an authenticator first only where the install requires one', async () => {
    account({ roles: ['lms-admin'] });
    await inTheLms();
    expect((await typedTheCode()).answer.body).toHaveProperty('signInPass');
    vi.stubEnv('REQUIRE_ADMIN_MFA', 'true');
    expect((await typedTheCode()).answer.body).toEqual({ existing: true });
  });

  it('leads to the usual sign-in where that page takes no emailed codes', async () => {
    keycloak.offersCode = false;
    account();
    await inTheLms();
    expect((await typedTheCode()).answer.body).toEqual({ existing: true });
  });

  it('does not lose them when the sign-in server is silent', async () => {
    await inTheLms();
    const app = server();
    const typed = await mailed(app);
    keycloak.failing = { status: 500 };
    const answer = await type(app, typed);
    expect(answer).toMatchObject({ status: 200, body: { existing: true } });
    expect(answer.body).toEqual({ existing: true });
    const said = JSON.stringify(logs.lines());
    expect(said).toContain('the sign-in server answered 500');
    expect(said).not.toContain(email);
  });

  it('opens no account after ten wrong codes in a day, over new codes and API instances', async () => {
    account();
    await inTheLms();
    for (let codes = 0; codes < 2; codes++) {
      const app = server();
      const { id, code } = await mailed(app);
      const wrong = code === '100000' ? '200000' : '100000';
      for (let tries = 0; tries < 5; tries++) {
        const answer = await type(app, { id, code: wrong });
        expect(answer.status).toBe(400);
        expect(JSON.stringify(answer.body)).toContain('incorrect or has expired');
      }
    }
    // The right one leads to the usual sign-in, which has its own limits and lock.
    const app = server();
    expect((await type(app, await mailed(app))).body).toEqual({ existing: true });
  });
});

describe('the right code from an account that is in no LMS', () => {
  const peopleOf = async (subject: string) =>
    t.db.select().from(schema.users).where(eq(schema.users.externalId, subject));

  it('makes the company they typed with them as its admin, and signs them in', async () => {
    const { id } = account();
    const kept = structuredClone(keycloak.users);
    const { answer, check } = await typedTheCode();
    expect(answer.body).toEqual({ existing: true, signInPass: expect.any(String) });

    const [person, ...others] = await peopleOf(id);
    expect(person).toMatchObject({ email, status: 'active' });
    expect(others).toEqual([]);
    const { organisationId } = person;
    const { organisations, organisationSetups, roleAssignments } = schema;
    expect(
      await t.db.select().from(organisations).where(eq(organisations.id, organisationId)),
    ).toMatchObject([{ name: 'Ash', slug: `ash-${serial}` }]);
    expect(
      await t.db.select().from(roleAssignments).where(eq(roleAssignments.userId, person.id)),
    ).toMatchObject([{ role: 'it_admin', orgUnitId: null }]);
    // Their first visit opens the setup.
    expect(
      await t.db
        .select()
        .from(organisationSetups)
        .where(eq(organisationSetups.organisationId, organisationId)),
    ).toEqual([]);
    expect(keycloak.users).toEqual(kept);
    expect(writes()).toEqual([]);

    // The code is used up, and a new sign-up finds them in it.
    const before = await companies();
    expect((await check()).status).toBe(400);
    const app = server();
    expect((await type(app, await mailed(app, 'elm'))).body).toMatchObject({ existing: true });
    expect(await companies()).toBe(before);
  });

  it('warns when that LMS takes the last place', async () => {
    account();
    const limit = (await companies()) + 1;
    vi.stubEnv('COMPANY_SIGN_UP_MAX_COMPANIES', String(limit));
    await typedTheCode();
    expect(logs.lines()).toContainEqual(
      expect.objectContaining({
        msg: 'company limit reached, no new company can be made',
        companies: limit,
        limit,
      }),
    );
  });

  it('makes it too where the code alone may not sign them in', async () => {
    keycloak.offersCode = false;
    const { id } = account();
    expect((await typedTheCode()).answer.body).toEqual({ existing: true });
    expect(await peopleOf(id)).toHaveLength(1);
  });

  it.each([
    ['is linked to a company or Google', { links: [{ identityProvider: 'company' }] }],
    ['comes from a directory', { federationLink: 'ldap-1' }],
    ['has an address that is not confirmed', { emailVerified: false }],
    ['is disabled', { enabled: false }],
    ['is disabled and signs in by code', { enabled: false, credentials: [], roles: [MARK] }],
  ])('makes nothing when the account %s', async (_why, facts) => {
    account(facts);
    const before = await companies();
    const app = server();
    const { id, code } = await mailed(app);
    const wrong = code === '100000' ? '200000' : '100000';
    expect(await type(app, { id, code: wrong })).toMatchObject({
      status: 400,
      body: { error: { code: 'validation_failed', details: [{ path: 'body.code' }] } },
    });
    expect((await type(app, { id, code })).body).toEqual({ existing: true });
    expect(await companies()).toBe(before);
    expect(writes()).toEqual([]);
  });

  it.each(['with', 'without'])('makes nothing for a kept account %s a company', async (which) => {
    const { id } = account();
    const organisationId = which === 'with' ? await seedOrganisation(t.db) : null;
    await t.db
      .insert(schema.vouchedAccounts)
      .values({ subject: id, alias: 'school', organisationId });
    const before = await companies();

    const { answer } = await typedTheCode();
    expect(await companies()).toBe(before);
    expect(await peopleOf(id)).toEqual([]);
    expect(answer.body).toEqual({ existing: true });
  });

  it('makes nothing for a person whose email was changed since they joined', async () => {
    const { id } = account();
    const older = { email: `was-${email}`, externalId: id };
    await seedPerson(t.db, await seedOrganisation(t.db), older);
    const before = await companies();
    expect((await typedTheCode()).answer.body).toMatchObject({ existing: true });
    expect(await companies()).toBe(before);
  });

  it('says so when the address went to someone else, or no more companies fit', async () => {
    const { id } = account();
    const app = server();
    const typed = await mailed(app);
    await t.db.insert(schema.organisations).values({ name: 'Ash', slug: `ash-${serial}` });
    expect(await type(app, typed)).toMatchObject({
      status: 409,
      body: { error: { details: [{ path: 'body.slug', message: `ash-${serial}-2` }] } },
    });
    vi.stubEnv('COMPANY_SIGN_UP_MAX_COMPANIES', '1');
    const full = server();
    expect(await type(full, await mailed(full, 'oak'))).toMatchObject({
      status: 409,
      body: { error: { details: [{ path: 'companies' }] } },
    });
    expect(await peopleOf(id)).toEqual([]);
  });
});
