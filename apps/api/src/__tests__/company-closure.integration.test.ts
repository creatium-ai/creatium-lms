import { randomBytes } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
import { ErrorBody, PERMISSIONS } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { openTestDb, seedPerson, type OpenTestDb } from '@open-lms/db/testing';
import { createApp } from '../app.js';
import { loadPrincipal } from '../auth/principal.js';
import { type RouteInfo } from '../http/route.js';
import { newLinkSecret } from '../invites/link.js';
import { fakeMailer } from '../mail/mailer.js';
import { testAccess } from '../mcp/__tests__/access-fixture.js';
import { secretBox } from '../modules/connectors/secret-box.js';
import { webhooksOn } from '../webhooks/__tests__/webhook-world.js';
import { newScimToken } from '../scim/auth.js';
import { testLaunchKey } from './launch-key.js';
import { localRequest } from './local-request.js';
import { seedPrincipal } from './people.js';
import { signedInAs } from './test-app.js';

let t: OpenTestDb;
beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
afterEach(() => vi.unstubAllEnvs());

async function company(slug: string) {
  const { db } = t;
  const [org] = await db.insert(schema.organisations).values({ name: slug, slug }).returning();
  const admin = await seedPrincipal(t, org.id, 'admin');
  const authenticate = signedInAs({ ...admin, permissions: [...PERMISSIONS] });
  const mailer = fakeMailer();
  const app = createApp({
    db,
    authenticate,
    mcp: testAccess(authenticate),
    launchKey: (await testLaunchKey()).key,
    connectors: { box: secretBox(randomBytes(32)) },
    webhooks: webhooksOn(),
    invites: { mailer, webOrigin: 'https://learn.example.test' },
  });
  const setClosed = (closed: boolean) =>
    db
      .update(schema.organisations)
      .set({ closedAt: closed ? new Date() : null })
      .where(eq(schema.organisations.id, org.id));
  return { app, org, admin, setClosed, mailer };
}

it('refuses every registered signed-in route on the next request, before input or permissions', async () => {
  const a = await company('maple');
  const b = await company('willow');
  const routes = (a.app.locals.routes as RouteInfo[]).filter((r) => r.access !== 'public');
  expect(routes.map((r) => r.path)).toEqual(expect.arrayContaining(['/me', '/people', '/invites']));
  expect((await localRequest(a.app, 'get', '/me')).status).toBe(200);
  await a.setClosed(true);
  for (const { method, path } of routes) {
    const response = await localRequest(a.app, method, path.replace(/:\w+/g, a.admin.id));
    expect(response.status, method + ' ' + path).toBe(403);
    expect(ErrorBody.parse(response.body).error, path).toMatchObject({
      code: 'company_closed',
      message: 'This LMS is closed. Ask the person who runs it.',
    });
    expect(response.headers['cache-control']).toBe('no-store');
  }
  expect((await localRequest(b.app, 'get', '/me')).status).toBe(200);
  expect((await localRequest(a.app, 'get', '/mcp')).status).toBe(403);
  expect((await localRequest(b.app, 'get', '/mcp')).status).toBe(405);
  await a.setClosed(false);
  expect((await localRequest(a.app, 'get', '/me')).status).toBe(200);
});

it('keeps the closed address hidden, rejects its directory and links, and does not accept a first sign-in', async () => {
  vi.stubEnv('COMPANY_ADDRESSES', 'true');
  await checkLinks(true);
  await checkLinks(false);
});

async function checkLinks(closed: boolean) {
  const { db } = t;
  const { app, org, setClosed, mailer } = await company(closed ? 'birch' : 'cedar');
  const { token, id, tokenHash } = newScimToken();
  await db.insert(schema.scimTokens).values({ organisationId: org.id, id, tokenHash });
  const email = org.name + '@example.test';
  const userId = await seedPerson(db, org.id, { email });
  const secret = newLinkSecret();
  await db.insert(schema.personInvites).values({
    organisationId: org.id,
    userId,
    tokenHash: secret.hash,
    expiresAt: new Date(Date.now() + 60_000),
  });
  await setClosed(closed);
  const scim = await localRequest(app, 'get', '/scim/v2/Users', undefined, {
    authorization: 'Bearer ' + token,
  });
  expect(scim.status).toBe(closed ? 401 : 200);
  if (closed) {
    expect(scim.body).toMatchObject({ schemas: ['urn:ietf:params:scim:api:messages:2.0:Error'] });
  }
  const address = await localRequest(app, 'get', '/companies/' + org.slug);
  expect(address.status).toBe(closed ? 404 : 200);
  const invite = await localRequest(app, 'get', '/invites/open/' + secret.value);
  expect(invite.status).toBe(closed ? 404 : 200);
  const sent = await localRequest(app, 'post', '/invites', { emails: ['guest-' + email] });
  expect(sent.status).toBe(closed ? 403 : 200);
  expect(mailer.sent).toHaveLength(closed ? 0 : 1);
  await checkFirstSignIn(closed, userId, email);
}

async function checkFirstSignIn(closed: boolean, userId: string, email: string) {
  const { db } = t;
  const first = createApp({
    db,
    authenticate: () => loadPrincipal(db, { subject: userId, emailVerified: true, email }),
  });
  const signed = await localRequest(first, 'get', '/me');
  expect(signed.status).toBe(closed ? 403 : 200);
  const [row] = await db.select().from(schema.users).where(eq(schema.users.id, userId));
  expect(row.externalId).toBe(closed ? null : userId);
}

it('stops queued invites if a company closes during account provisioning', async () => {
  const closing = await company('elm');
  const other = await company('pine');
  const accounts = {
    ensureFor: vi.fn(async () => {
      await closing.setClosed(true);
    }),
  };
  const app = createApp({
    db: t.db,
    authenticate: signedInAs(closing.admin),
    invites: { mailer: closing.mailer, accounts, webOrigin: 'https://learn.example.test' },
  });
  const emails = Array.from({ length: 12 }, (_, i) => 'guest-' + i + '@example.test');
  const refused = await localRequest(app, 'post', '/invites', { emails });
  expect(refused.status).toBe(403);
  expect(refused.body).toMatchObject({ error: { code: 'company_closed' } });
  expect(accounts.ensureFor.mock.calls.length).toBeLessThan(emails.length);
  expect(closing.mailer.sent).toEqual([]);
  const open = await localRequest(other.app, 'post', '/invites', { emails: ['pine@example.test'] });
  expect(open.status).toBe(200);
  expect(other.mailer.sent).toHaveLength(1);
});
