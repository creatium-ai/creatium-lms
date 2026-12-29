import { generateKeyPairSync, sign } from 'node:crypto';
import { schema } from '@open-lms/db';
import { openTestDb, seedOrganisation, seedPerson, type OpenTestDb } from '@open-lms/db/testing';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { PERSON, signedInAs, testApp } from '../../__tests__/test-app.js';
import { keepSignIn } from '../../auth/signed-in-at.js';
import { ApiError } from '../../errors.js';
import { fakeMailer, noMailer, type Mailer } from '../../mail/mailer.js';
import { registerMyDesktopLinkRoutes } from '../my-desktop-link.js';

const path = '/me/desktop-link';
const subject = 'desktop-owner';
const email = 'person@example.test';
const webOrigin = 'https://learn.example.test';
const learner = { admin: false };
const admin = { admin: true };
let t: OpenTestDb;
let organisationId: string;
let id: string;

function release() {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  const file = (name: string) => ({ name, sha256: 'a'.repeat(64), bytes: 12345 });
  const data = Buffer.from(
    JSON.stringify({
      version: '1.2.3',
      windows: file('Setup.exe'),
      apple: file('Apple.dmg'),
      intel: file('Intel.dmg'),
    }),
  );
  vi.stubEnv('DESKTOP_DOWNLOADS_URL', 'https://files.example.test/downloads');
  vi.stubEnv(
    'DESKTOP_PUBLIC_KEY',
    publicKey.export({ format: 'der', type: 'spki' }).toString('base64'),
  );
  vi.stubEnv(
    'DESKTOP_RELEASE',
    JSON.stringify({
      payload: data.toString('base64'),
      signature: sign(null, data, privateKey).toString('base64'),
    }),
  );
}

beforeAll(async () => {
  t = await openTestDb();
  organisationId = await seedOrganisation(t.db);
  id = await seedPerson(t.db, organisationId, { status: 'active', externalId: subject, email });
});
beforeEach(async () => {
  release();
  vi.stubEnv('COMPANY_ADDRESSES', 'true');
  await t.db
    .update(schema.organisations)
    .set({ slug: 'north-school', desktopApp: true })
    .where(eq(schema.organisations.id, organisationId));
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});
afterAll(() => t.close());

function asMe(
  mailer: Mailer,
  options: {
    admin?: boolean;
    verified?: boolean;
    address?: string;
    company?: string;
    noOrigin?: boolean;
  } = {},
) {
  const principal = keepSignIn(
    {
      ...PERSON,
      id,
      organisationId: options.company ?? organisationId,
      email,
      permissions: options.admin ? ['platform.manage'] : [],
    },
    { subject, email: options.address ?? email, emailVerified: options.verified ?? true },
    true,
  );
  const setup = { mailer, webOrigin: options.noOrigin ? undefined : webOrigin };
  const { app } = testApp(
    (api) => registerMyDesktopLinkRoutes(api, () => t.db, setup),
    signedInAs(principal),
  );
  return request(app);
}

it('requires sign-in even for the availability check', async () => {
  const mailer = fakeMailer();
  const { app } = testApp(
    (api) => registerMyDesktopLinkRoutes(api, () => t.db, { mailer, webOrigin }),
    () => Promise.reject(new ApiError('unauthenticated', 'Sign in')),
  );
  await request(app).get(path).expect(401);
  await request(app).post(path).send(learner).expect(401);
  expect(mailer.sent).toHaveLength(0);
});

it('uses the verified recipient, active company and configured web origin only', async () => {
  const mail = fakeMailer();
  const me = asMe(mail);
  await me.get(path).expect(200, { admin: false, learner: true });
  await me
    .post(path)
    .set('Host', 'wrong.example.test')
    .set('X-Forwarded-Host', 'other.example.test')
    .send(learner)
    .expect(200, { sent: true });
  const url = webOrigin + '/settings/desktop?address=north-school';
  expect(mail.sent).toHaveLength(1);
  expect(mail.sent[0].to).toBe(email);
  expect(mail.sent[0].text).toContain(url);
  expect(mail.sent[0].html).toContain('href="' + url + '"');
  expect(mail.sent[0].text).not.toContain('files.example.test');
  await me
    .post(path)
    .send({ ...learner, to: 'other@example.test' })
    .expect(400);
  await me
    .post(path)
    .send({ ...learner, url: 'https://other.example.test/' })
    .expect(400);
  await me.post(path).query({ email: 'other@example.test' }).send(learner).expect(400);
  await me.post(path).send(admin).expect(404);
  expect(mail.sent).toHaveLength(1);
});

it('rechecks visibility and restricts the admin page even when the learner page is hidden', async () => {
  const mail = fakeMailer();
  const me = asMe(mail);
  await me.get(path).expect(200, { admin: false, learner: true });
  await t.db
    .update(schema.organisations)
    .set({ desktopApp: false })
    .where(eq(schema.organisations.id, organisationId));
  await me.post(path).send(learner).expect(404);
  const manager = asMe(mail, admin);
  await manager.get(path).expect(200, { admin: true, learner: false });
  await manager.post(path).send(admin).expect(200, { sent: true });
  expect(mail.sent).toHaveLength(1);
  expect(mail.sent[0].text).toContain(
    webOrigin + '/admin/settings/general/desktop?address=north-school',
  );
});

it('offers copying only when mail, signed releases, origin, membership or email proof is missing', async () => {
  const mail = fakeMailer();
  const other = await seedOrganisation(t.db);
  for (const me of [
    asMe(noMailer),
    asMe(mail, { company: other }),
    asMe(mail, { verified: false }),
    asMe(mail, { address: 'somebody@example.test' }),
    asMe(mail, { noOrigin: true }),
  ]) {
    await me.get(path).expect(200, { admin: false, learner: false });
    await me.post(path).send(learner).expect(404);
  }
  const otherPublisher = generateKeyPairSync('ed25519').publicKey;
  vi.stubEnv(
    'DESKTOP_PUBLIC_KEY',
    otherPublisher.export({ format: 'der', type: 'spki' }).toString('base64'),
  );
  await asMe(mail).post(path).send(learner).expect(404);
  vi.stubEnv('DESKTOP_RELEASE', 'off');
  await asMe(mail).post(path).send(learner).expect(404);
  expect(mail.sent).toHaveLength(0);
});

it('limits both destinations together to three attempts per hour, including failed sends', async () => {
  vi.stubEnv('COMPANY_ADDRESSES', 'false');
  const now = vi.spyOn(Date, 'now').mockReturnValue(Date.now());
  const mail = fakeMailer(() => ({ outcome: 'failed', reason: 'EDNS' }));
  const me = asMe(mail, admin);
  for (const body of [admin, learner, admin]) {
    await me.post(path).send(body).expect(200, { sent: false });
  }
  const response = await me.post(path).send(learner).expect(429);
  expect(response.headers['retry-after']).toBe('3600');
  expect(mail.sent).toHaveLength(3);
  expect(mail.sent[0].text).not.toContain('?address=');
  now.mockReturnValue(Date.now() + 3_600_000);
  await me.post(path).send(learner).expect(200, { sent: false });
  expect(mail.sent).toHaveLength(4);
});
