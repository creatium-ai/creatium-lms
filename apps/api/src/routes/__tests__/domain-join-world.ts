import { expect, vi } from 'vitest';
import { CompanySignUpResponse } from '@open-lms/contracts';
import { seedPerson, type OpenTestDb } from '@open-lms/db/testing';
import { schema, type Database } from '@open-lms/db';
import { localRequest } from '../../__tests__/local-request.js';
import { createApp } from '../../app.js';
import { fakeMailer } from '../../mail/mailer.js';
import {
  ADMIN,
  fakeHttp,
  ok,
  SETTINGS,
  tokenAnswer,
} from '../../sign-in-accounts/__tests__/fake-http.js';
import { keycloakAccounts } from '../../sign-in-accounts/keycloak.js';

/** The mail shows the code in two groups. The page takes out the space. */
export const codeIn = (text: string) => /\b\d{5} \d{5}\b/.exec(text)![0].replace(' ', '');

export function joinWorld(db: Database, path: string, email: string) {
  const mailer = fakeMailer();
  const fake = fakeHttp(tokenAnswer());
  const code = { on: true };
  const accounts = keycloakAccounts(SETTINGS, {
    http: fake.http,
    log: () => undefined,
    fetch: async () => new Response('', { headers: { 'X-LMS-Code-Sign-In': code.on ? '1' : '0' } }),
  });
  const app = createApp({
    db,
    invites: { mailer, accounts, webOrigin: 'https://learn.example.test' },
  });
  const send = (address = email, company = path) =>
    localRequest(app, 'post', company + '/join', { email: address });
  const confirm = (proof: object, company = path) =>
    localRequest(app, 'post', company + '/join/confirm', proof);
  const ask = async (address = email) => {
    const before = mailer.sent.length;
    const { id } = CompanySignUpResponse.parse((await send(address)).body);
    await vi.waitFor(() => expect(mailer.sent.length).toBeGreaterThan(before));
    return { id, code: codeIn(mailer.sent[before].text) };
  };
  return { app, mailer, send, confirm, fake, code, ask };
}

export function newAccount(fake: ReturnType<typeof fakeHttp>) {
  fake.next(
    ok([]),
    { ...ok(undefined, 201), location: ADMIN + '/users/account' },
    ok([]),
    ok([{ id: 'mark', name: 'lms-signs-in-by-code' }]),
    ok(undefined, 204),
  );
}

export async function seedJoinCompany(db: Database, slug: string) {
  vi.stubEnv('COMPANY_ADDRESSES', 'true');
  vi.stubEnv('COMPANY_SIGN_UP', 'false');
  vi.stubEnv('REQUIRE_ADMIN_MFA', 'true');
  const path = '/companies/' + slug;
  const domain = slug + '.example';
  const email = 'alex@' + domain;
  const [company] = await db
    .insert(schema.organisations)
    .values({ slug, name: 'Elm & Oak' })
    .returning();
  const org = company.id;
  await db
    .insert(schema.domainJoinSettings)
    .values({ organisationId: org, enabled: true, version: 1 });
  await db.insert(schema.domainJoinDomains).values({ organisationId: org, domain });
  return { path, email, org };
}

export async function protectAccount(
  db: OpenTestDb['db'],
  kind: string,
  org: string,
  email: string,
  fake: ReturnType<typeof fakeHttp>,
) {
  const id = crypto.randomUUID();
  if (kind === 'renamed') {
    await seedPerson(db, org, {
      email: 'old@school.example',
      externalId: id,
      status: 'deactivated',
      deactivatedAt: new Date(),
    });
  }
  if (kind === 'managed') {
    await db
      .insert(schema.vouchedAccounts)
      .values({ subject: id, alias: 'school', organisationId: org });
  }
  fake.next(
    ok([{ id, email, enabled: kind !== 'disabled', emailVerified: true }]),
    ok([]),
    ok([]),
    ok([{ name: 'lms-signs-in-by-code' }]),
  );
}

export async function inviteAfterRequest(db: OpenTestDb['db'], org: string, address: string) {
  const userId = await seedPerson(db, org, { email: address, status: 'invited' });
  await db.insert(schema.personInvites).values({
    organisationId: org,
    userId,
    tokenHash: 'c'.repeat(64),
    expiresAt: new Date(Date.now() + 60_000),
  });
}
