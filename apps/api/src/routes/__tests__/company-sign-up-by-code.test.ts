import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import {
  CheckCompanySignUpResponse,
  CompanySignInPass,
  CompanySignUpResponse,
  ErrorBody,
} from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { openTestDb, seedOrganisation, seedPerson, type OpenTestDb } from '@open-lms/db/testing';
import { createLogger } from '@open-lms/logger';
import { captureLogs } from '@open-lms/logger/testing';
import { localRequest } from '../../__tests__/local-request.js';
import { createApp } from '../../app.js';
import { loadPrincipal } from '../../auth/principal.js';
import { fakeMailer } from '../../mail/mailer.js';
import {
  startFakeKeycloak,
  type FakeKeycloak,
} from '../../sign-in-accounts/__tests__/fake-server.js';
import { fetchHttp } from '../../sign-in-accounts/http.js';
import { keycloakAccounts } from '../../sign-in-accounts/keycloak.js';

const START = '/company-sign-up';
const MARK = 'lms-signs-in-by-code';
const PASSWORD = 'a sample passphrase';
let t: OpenTestDb;
let keycloak: FakeKeycloak;
let mailer = fakeMailer();
let logs = captureLogs();
let company: { name: string; slug: string; email: string };
let serial = 0;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  vi.stubEnv('COMPANY_SIGN_UP', 'true');
  vi.stubEnv('COMPANY_ADDRESSES', 'true');
  vi.stubEnv('REQUIRE_ADMIN_MFA', undefined);
  serial++;
  company = { name: 'Elm School', slug: `elm-${serial}`, email: `sam${serial}@example.test` };
  keycloak = await startFakeKeycloak();
  keycloak.offersCode = true;
  keycloak.receipts = true;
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
type App = ReturnType<typeof server>;
const post = (app: App, path: string, body: object) =>
  localRequest(app, 'post', START + path, body);
const status = async (app: App) => (await localRequest(app, 'get', START)).body;
const pathOf = (body: unknown) => ErrorBody.parse(body).error.details?.[0].path;

/** Asks for a code and reads it from the mail. */
async function asked(app: App) {
  const before = mailer.sent.length;
  const answer = await post(app, '', company);
  await vi.waitFor(() => expect(mailer.sent.length).toBeGreaterThan(before));
  const { id } = CompanySignUpResponse.parse(answer.body);
  return { id, code: /\b\d{6}\b/.exec(mailer.sent[before].text)?.[0] };
}

async function proven(app: App) {
  const { id, code } = await asked(app);
  const answer = await post(app, '/check', { id, code });
  expect(answer.status).toBe(200);
  return { id, code, proof: CheckCompanySignUpResponse.parse(answer.body).proof };
}

const companies = () =>
  t.db.select().from(schema.organisations).where(eq(schema.organisations.slug, company.slug));
const account = () => keycloak.userOf(company.email);
const wrongFor = (code?: string) => (code === '100000' ? '200000' : '100000');

it('opens a company without a password: a marked account, a pass, and no authenticator', async () => {
  const app = server();
  expect(await status(app)).toEqual({ enabled: true, passwordRequired: false });
  const { id, proof } = await proven(app);

  const answer = await post(app, '/confirm', { id, proof });

  expect(answer.status).toBe(200);
  const { signInPass } = answer.body as { signInPass: string };
  const [subject] = CompanySignInPass.parse(signInPass).split('.');
  expect(Buffer.from(subject, 'base64url').toString()).toBe(account()?.id);
  expect(account()).toMatchObject({ credentials: [], emailVerified: true, enabled: true });
  expect(account()?.roles).toEqual(['default-roles-lms', MARK]);
  const person = await loadPrincipal(t.db, {
    subject: account()!.id,
    email: company.email,
    emailVerified: true,
  });
  expect(person.roles).toEqual(['it_admin']);
  expect(person.adminNeedsCode).toBeUndefined();
});

it('gives the admin role before the mark where every admin needs a second step', async () => {
  vi.stubEnv('REQUIRE_ADMIN_MFA', 'true');
  const app = server();
  const { id, proof } = await proven(app);
  expect((await post(app, '/confirm', { id, proof })).status).toBe(200);
  expect(account()?.roles).toEqual(['default-roles-lms', 'lms-admin', MARK]);
});

it('still takes a password, and leaves the mark off then', async () => {
  const app = server();
  const { id, proof } = await proven(app);
  expect((await post(app, '/confirm', { id, proof, password: PASSWORD })).status).toBe(200);
  expect(account()?.credentials).toEqual([{ type: 'password', value: PASSWORD, temporary: false }]);
  expect(account()?.roles).toEqual(['default-roles-lms']);
});

it('uses a code up in the check: no second check, no confirmation with it, no replayed proof', async () => {
  const app = server();
  const { id, code, proof } = await proven(app);
  for (const [path, body] of [
    ['/check', { id, code }],
    ['/confirm', { id, code }],
    ['/confirm', { id, proof: 'A'.repeat(43) }],
    ['/confirm', { id: crypto.randomUUID(), proof }],
  ] as const) {
    const answer = await post(app, path, body);
    expect([answer.status, pathOf(answer.body)]).toEqual([400, 'body.code']);
  }
  expect(await companies()).toEqual([]);
  expect((await post(app, '/confirm', { id, proof })).status).toBe(200);
  expect((await post(app, '/confirm', { id, proof })).status).toBe(400);
  expect(JSON.stringify(logs.lines())).not.toContain(proof);
});

it('never lets the check stand in for the confirmation', async () => {
  const app = server();
  const { id } = await proven(app);
  for (const body of [{ id }, { id, password: PASSWORD }]) {
    expect((await post(app, '/confirm', body)).status).toBe(400);
  }
  expect(await companies()).toEqual([]);
  expect(account()).toBeUndefined();
});

it('ends a code after five wrong checks, also for the right code and the confirmation', async () => {
  const app = server();
  const { id, code } = await asked(app);
  for (let i = 0; i < 5; i++) {
    expect((await post(app, '/check', { id, code: wrongFor(code) })).status).toBe(400);
  }
  expect((await post(app, '/check', { id, code })).status).toBe(400);
  expect((await post(app, '/confirm', { id, code })).status).toBe(400);
});

it('refuses an expired code and an expired proof', async () => {
  const app = server();
  const expire = (id: string) =>
    t.db
      .update(schema.companySignUps)
      .set({ expiresAt: new Date(0) })
      .where(eq(schema.companySignUps.id, id));
  const first = await asked(app);
  await expire(first.id);
  expect((await post(app, '/check', first)).status).toBe(400);
  const { id, proof } = await proven(app);
  await expire(id);
  expect((await post(app, '/confirm', { id, proof })).status).toBe(400);
});

it('counts checks and confirmations against one limit for each address', async () => {
  vi.stubEnv('COMPANY_SIGN_UP_CONFIRMS_PER_IP', '2');
  const app = server();
  const guess = { id: crypto.randomUUID(), code: '123456' };
  expect((await post(app, '/check', guess)).status).toBe(400);
  expect((await post(app, '/confirm', guess)).status).toBe(400);
  expect((await post(app, '/check', guess)).status).toBe(429);
});

it('says nothing about an email that belongs to a person of another company', async () => {
  const app = server();
  await seedPerson(t.db, await seedOrganisation(t.db), { email: company.email });
  const { id, code } = await asked(app);
  expect(code).toBeUndefined();
  const known = await post(app, '/check', { id, code: '123456' });
  const never = await post(app, '/check', { id: crypto.randomUUID(), code: '123456' });
  const said = (body: unknown) => ({ ...ErrorBody.parse(body).error, requestId: undefined });
  expect(known.status).toBe(never.status);
  expect(said(known.body)).toEqual(said(never.body));
});

it('asks for a password where no code could be mailed, and creates nothing without one', async () => {
  keycloak.offersCode = false;
  const app = server();
  expect(await status(app)).toEqual({ enabled: true, passwordRequired: true });
  const { id, proof } = await proven(app);
  const refused = await post(app, '/confirm', { id, proof });
  expect([refused.status, pathOf(refused.body)]).toEqual([400, 'body.password']);
  expect(account()).toBeUndefined();
  expect((await post(app, '/confirm', { id, proof, password: PASSWORD })).status).toBe(200);
});

it('undoes the company when the mark cannot be given, and the same proof works later', async () => {
  const app = server();
  const { id, proof } = await proven(app);
  keycloak.failing = { roleStatus: 500 };
  expect((await post(app, '/confirm', { id, proof })).status).toBe(503);
  expect(await companies()).toEqual([]);
  expect(account()?.roles).toEqual(['default-roles-lms']);
  keycloak.failing = {};
  expect((await post(app, '/confirm', { id, proof })).status).toBe(200);
  expect(account()?.roles).toContain(MARK);
});

it('needs no saved state for a closed tab: start again before, sign in by code after', async () => {
  const app = server();
  await proven(app);
  // The tab is closed before the end. Nothing was made, so the person starts again.
  expect(account()).toBeUndefined();
  const { id, proof } = await proven(app);
  expect((await post(app, '/confirm', { id, proof })).status).toBe(200);
  // Closed after the end, before the pass was used. A new start only points to the sign-in page,
  // where the mark lets them have a code. No second company is made.
  const before = mailer.sent.length;
  company = { ...company, slug: `${company.slug}-again` };
  await post(app, '', company);
  await vi.waitFor(() => expect(mailer.sent.length).toBeGreaterThan(before));
  expect(mailer.sent[before].text).toContain('/auth/sign-in');
  expect(mailer.sent[before].text).not.toMatch(/\b\d{6}\b/);
  expect(account()?.roles).toContain(MARK);
});

it('takes up an account that a cut-off sign-up left marked, as the mailbox is proven again', async () => {
  const app = server();
  keycloak.users.push({
    id: crypto.randomUUID(),
    username: company.email,
    email: company.email,
    emailVerified: true,
    enabled: true,
    credentials: [],
    links: [],
    roles: ['default-roles-lms', MARK],
  });
  const { id, proof } = await proven(app);
  const answer = await post(app, '/confirm', { id, proof });
  // No pass: this account was not made just now. They sign in with an emailed code.
  expect(answer).toMatchObject({ status: 200, body: { ok: true } });
  expect(answer.body).not.toHaveProperty('signInPass');
});

it.each([
  ['has a password', { credentials: [{ type: 'password', value: 'theirs', temporary: false }] }],
  ['is linked to a school', { links: [{ identityProvider: 'school' }] }],
  ['comes from a directory', { federationLink: 'ldap-1' }],
])('leaves an account alone that %s and appeared after the code', async (_why, facts) => {
  const app = server();
  const { id, proof } = await proven(app);
  keycloak.users.push({
    id: crypto.randomUUID(),
    username: company.email,
    email: company.email,
    emailVerified: true,
    enabled: true,
    credentials: [],
    links: [],
    roles: [],
    ...facts,
  });
  const refused = await post(app, '/confirm', { id, proof });
  expect([refused.status, pathOf(refused.body)]).toEqual([400, 'body.code']);
  expect(account()?.roles).toEqual([]);
  expect(await companies()).toEqual([]);
});
