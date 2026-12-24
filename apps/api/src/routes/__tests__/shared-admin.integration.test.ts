import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { COMPANY_HEADERS } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { openTestDb, seedOrganisation, seedPerson, type OpenTestDb } from '@open-lms/db/testing';
import { loggedApp } from '../../__tests__/logged-app.js';
import { startSignIn, type SignIn } from '../../__tests__/sign-in.js';
import { fakeMailer } from '../../mail/mailer.js';
import {
  startFakeKeycloak,
  type FakeKeycloak,
  type FakeUser,
} from '../../sign-in-accounts/__tests__/fake-server.js';
import { fetchHttp } from '../../sign-in-accounts/http.js';
import { keycloakAccounts } from '../../sign-in-accounts/keycloak.js';

// An install that asks every admin for a one-time code, and one account in two of its LMSs.

const CODE_ROLE = 'lms-admin';
const PROVEN = ['pwd', 'otp'];
const PASSWORD = { type: 'password', value: 'the old one', temporary: false };
const OTP = { type: 'otp', value: 'x', temporary: false, id: 'otp-1', createdDate: 1 };

let t: OpenTestDb;
let signIn: SignIn;
let keycloak: FakeKeycloak;
let app: ReturnType<typeof loggedApp>['app'];
let serial = 0;

beforeAll(async () => {
  t = await openTestDb();
  signIn = await startSignIn(t.db);
  keycloak = await startFakeKeycloak();
});
afterAll(async () => {
  await keycloak.close();
  await signIn.idp.close();
  await t.close();
});
beforeEach(() => {
  for (const name of ['COMPANY_SIGN_UP', 'COMPANY_ADDRESSES', 'COMPANY_SHARED_ACCOUNTS']) {
    vi.stubEnv(name, 'true');
  }
  vi.stubEnv('REQUIRE_ADMIN_MFA', 'true');
  const accounts = keycloakAccounts(keycloak.settings, { http: fetchHttp(), log: () => undefined });
  const invites = { mailer: fakeMailer(), accounts };
  app = loggedApp({ db: t.db, authenticate: signIn.authenticate, invites }).app;
});
afterEach(() => vi.unstubAllEnvs());

type Method = 'get' | 'put' | 'delete';

async function ask(who: string, line: string, open: string, amr = ['pwd'], body?: object) {
  const [method, path] = line.split(' ') as [Method, string];
  const token = await signIn.idp.token({
    sub: who,
    amr,
    auth_time: Math.floor(Date.now() / 1000) - 10,
    sign_in_service_reported: true,
  });
  const agent = request(app);
  return agent[method](path)
    .set('authorization', `Bearer ${token}`)
    .set({ [COMPANY_HEADERS.open]: open, [COMPANY_HEADERS.page]: open })
    .send(body);
}

/** An admin of the first LMS and a learner in the second. */
async function sharedAdmin(credentials: object[], roles: string[] = []) {
  const id = `shared-admin-${++serial}`;
  const email = `${id}@example.test`;
  const [first, second] = [await seedOrganisation(t.db), await seedOrganisation(t.db)];
  const person = { externalId: id, email, status: 'active' as const };
  const userId = await seedPerson(t.db, first, person);
  await seedPerson(t.db, second, person);
  await t.db
    .insert(schema.roleAssignments)
    .values({ organisationId: first, userId, role: 'admin' });
  const account = {
    id,
    username: id,
    email,
    emailVerified: true,
    enabled: true,
    credentials: [...credentials],
    links: [],
    roles: [...roles],
  } as FakeUser;
  keycloak.users.push(account);
  return { id, first, second, account };
}

it('lets a shared admin in once they set up a code and turned it on themselves', async () => {
  const { id, first, account } = await sharedAdmin([PASSWORD]);
  const me = await ask(id, 'get /me', first);
  expect(me.body).toMatchObject({ roles: [], adminNeedsCode: 'local' });
  expect((await ask(id, 'get /me/sign-in', first)).body.twoStep.forAdmin).toBe('set_up');
  expect((await ask(id, 'put /me/two-step', first)).status).toBe(409);
  expect(account.roles).toEqual([]);

  // At the sign-in server.
  account.credentials.push(OTP);
  expect((await ask(id, 'get /me/sign-in', first)).body.twoStep.forAdmin).toBe('use');
  expect((await ask(id, 'put /me/two-step', first)).status).toBe(200);
  expect(account.roles).toEqual([CODE_ROLE]);

  // Turning it on lets nobody in: the next sign-in has to prove the code.
  expect((await ask(id, 'get /me', first)).body.roles).toEqual([]);
  expect((await ask(id, 'get /me', first, PROVEN)).body.roles).toEqual(['admin']);
});

it('offers that only where the admin role waits, and only with shared accounts', async () => {
  const { id, first, second, account } = await sharedAdmin([PASSWORD, OTP]);
  const there = await ask(id, 'get /me/sign-in', second);
  expect(there.body.twoStep).not.toHaveProperty('forAdmin');
  expect((await ask(id, 'put /me/two-step', second)).status).toBe(409);
  vi.stubEnv('COMPANY_SHARED_ACCOUNTS', 'false');
  expect((await ask(id, 'put /me/two-step', first)).status).toBe(409);
  expect(account.roles).toEqual([]);
});

it('keeps the code on while the account is an admin in any LMS, whichever is open', async () => {
  const { id, first, second, account } = await sharedAdmin([PASSWORD, OTP], [CODE_ROLE]);
  for (const open of [first, second]) {
    const { body } = await ask(id, 'get /me/sign-in', open, PROVEN);
    expect(body.twoStep.canTurnOff).toBe(false);
    expect((await ask(id, 'delete /me/two-step', open, PROVEN)).status).toBe(409);
  }
  expect(account.credentials).toHaveLength(2);
  expect(account.roles).toEqual([CODE_ROLE]);
});

it('takes no new password from a sign-in without the code, whichever LMS is open', async () => {
  const { id, first, second, account } = await sharedAdmin([PASSWORD, OTP], [CODE_ROLE]);
  const body = { password: 'a sample passphrase' };
  for (const open of [first, second]) {
    const refused = await ask(id, 'put /me/password', open, ['pwd'], body);
    expect(refused.body.error.code).toBe('sign_in_again');
  }
  expect(account.credentials[0].value).toBe('the old one');
  expect((await ask(id, 'put /me/password', second, PROVEN, body)).status).toBe(200);
});
