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
async function mailed(app: App) {
  const before = mailer.sent.length;
  const company = { name: 'Ash', slug: `ash-${serial}`, email };
  const { body } = await localRequest(app, 'post', START, company);
  await vi.waitFor(() => expect(mailer.sent.length).toBeGreaterThan(before));
  const { id } = CompanySignUpResponse.parse(body);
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
    ['is an admin who has no authenticator yet', { roles: ['lms-admin'] }],
    ['waits for its first password', { credentials: [] }],
  ])('leads to the usual sign-in when the account %s', async (_why, facts) => {
    account(facts);
    await inTheLms();
    const { answer } = await typedTheCode();
    expect(answer).toMatchObject({ status: 200, body: { existing: true } });
    expect(answer.body).toEqual({ existing: true });
    expect(writes()).toEqual([]);
  });

  it('leads to the usual sign-in where that page takes no emailed codes', async () => {
    keycloak.offersCode = false;
    account();
    await inTheLms();
    expect((await typedTheCode()).answer.body).toEqual({ existing: true });
  });

  it('signs in an account that has not been to the LMS yet, and makes no company', async () => {
    account();
    const before = await companies();
    const { answer } = await typedTheCode();
    expect(answer.body).toEqual({ existing: true, signInPass: expect.any(String) });
    expect(await companies()).toBe(before);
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
