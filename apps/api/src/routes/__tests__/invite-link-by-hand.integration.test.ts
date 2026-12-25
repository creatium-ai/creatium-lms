import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { COMPANY_HEADERS } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { openTestDb, seedOrganisation, seedPerson, type OpenTestDb } from '@open-lms/db/testing';
import { startSignIn, type SignIn } from '../../__tests__/sign-in.js';
import { loggedApp } from '../../__tests__/logged-app.js';
import { fakeMailer, noMailer, type Mailer } from '../../mail/mailer.js';
import {
  startFakeKeycloak,
  type FakeKeycloak,
} from '../../sign-in-accounts/__tests__/fake-server.js';
import { fetchHttp } from '../../sign-in-accounts/http.js';
import { keycloakAccounts } from '../../sign-in-accounts/keycloak.js';

// Who gets an invite's link to pass on by hand when no mail went out.

let t: OpenTestDb;
let signIn: SignIn;
let keycloak: FakeKeycloak;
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
  vi.stubEnv('COMPANY_SIGN_UP', 'true');
  vi.stubEnv('COMPANY_ADDRESSES', 'true');
  vi.stubEnv('COMPANY_SHARED_ACCOUNTS', 'false');
});
afterEach(() => vi.unstubAllEnvs());

const failing = () => fakeMailer(() => ({ outcome: 'failed', reason: 'ECONNREFUSED' }));

const appWith = (mailer: Mailer) => {
  const accounts = keycloakAccounts(keycloak.settings, { http: fetchHttp(), log: () => undefined });
  const invites = { mailer, accounts, webOrigin: 'https://learn.example.test' };
  return loggedApp({ db: t.db, authenticate: signIn.authenticate, invites }).app;
};

async function adminOf(organisationId: string) {
  const sub = `by-hand-${++serial}`;
  const email = `${sub}@example.test`;
  const userId = await seedPerson(t.db, organisationId, {
    externalId: sub,
    email,
    status: 'active',
  });
  await t.db.insert(schema.roleAssignments).values({ organisationId, userId, role: 'it_admin' });
  return { authorization: `Bearer ${await signIn.idp.token({ sub, email })}` };
}

async function inviteFrom(mailer: Mailer, email: string) {
  const org = await seedOrganisation(t.db);
  const headers = { ...(await adminOf(org)), [COMPANY_HEADERS.page]: org };
  const sent = await request(appWith(mailer))
    .post('/invites')
    .set(headers)
    .send({ emails: [email] });
  expect(sent.status).toBe(200);
  return {
    org,
    headers,
    result: sent.body.results[0] as { mail: string; link?: string; personId: string },
  };
}

it.each(['true', 'false'])(
  'gives no link after a failed mail where companies sign themselves up, with sharing %s',
  async (sharing) => {
    vi.stubEnv('COMPANY_SHARED_ACCOUNTS', sharing);
    const { result } = await inviteFrom(failing(), `by-hand-${++serial}@new.example.test`);
    expect(result.mail).toBe('failed');
    expect(result).not.toHaveProperty('link');
  },
);

it('gives the link on an install of one owner, and where no mail is set up', async () => {
  const email = () => `by-hand-${++serial}@new.example.test`;
  expect((await inviteFrom(noMailer, email())).result.link).toBeDefined();
  vi.stubEnv('COMPANY_SIGN_UP', 'false');
  expect((await inviteFrom(failing(), email())).result.link).toBeDefined();
});
