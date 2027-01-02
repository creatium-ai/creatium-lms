import { IncomingMessage, ServerResponse } from 'node:http';
import { Socket } from 'node:net';
import { eq } from 'drizzle-orm';
import { type Express } from 'express';
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
import { ErrorBody } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { openTestDb, type OpenTestDb } from '@open-lms/db/testing';
import { PERSON, signedInAs } from '../../__tests__/test-app.js';
import { createApp } from '../../app.js';
import { type RouteInfo } from '../../http/route.js';
import { buildApiDocument } from '../../openapi/document.js';

const LOOK = { mainColor: '#10515A', accentColor: '#C2410C' };
const LOGO = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1]);
const ADDRESS = '/companies/green-hill';
let t: OpenTestDb;
let organisationId: string;
const PHOTO = Buffer.from([0xff, 0xd8, 0xff, 7]);
let version: string;
let iconVersion: string;
let photoVersion: string;

beforeAll(async () => {
  t = await openTestDb();
  const [branded] = await t.db
    .insert(schema.organisations)
    .values([
      { name: 'Green Hill', slug: 'green-hill' },
      { name: 'Blue Lake', slug: 'blue-lake' },
      { name: 'Hidden Grove', slug: null },
    ])
    .returning();
  organisationId = branded.id;
  await t.db.insert(schema.brandLooks).values({ organisationId, ...LOOK });
  const [logo] = await t.db
    .insert(schema.brandLogos)
    .values({ organisationId, bytes: LOGO, contentType: 'image/png' })
    .returning();
  version = logo.version;
  const [icon] = await t.db
    .insert(schema.brandIcons)
    .values({ organisationId, bytes: LOGO, contentType: 'image/png' })
    .returning();
  iconVersion = icon.version;
  await t.db
    .insert(schema.learnerBackgrounds)
    .values({ organisationId, bytes: Buffer.from('private'), contentType: 'image/jpeg' });
  const photo = { organisationId, bytes: PHOTO, contentType: 'image/jpeg' } as const;
  await t.db.insert(schema.adminHomePictures).values(photo);
  const [signIn] = await t.db.insert(schema.signInPictures).values(photo).returning();
  photoVersion = signIn.version;
});

afterAll(() => t.close());
afterEach(() => vi.unstubAllEnvs());

function app(flag: string | undefined) {
  vi.stubEnv('COMPANY_ADDRESSES', flag);
  return createApp({ db: t.db });
}

// Dispatch to the real Express router in-process, without opening a port for each guess.
async function get(server: Express, path: string, status: number) {
  const req = new IncomingMessage(new Socket());
  req.method = 'GET';
  req.url = path;
  req.headers['x-request-id'] = 'check';
  const res = new ServerResponse(req);
  const body = await new Promise<unknown>((resolve) => {
    res.end = (chunk: unknown) => {
      resolve(chunk);
      return res;
    };
    server(req, res);
  });
  expect(res.statusCode, path).toBe(status);
  if (path.startsWith('/companies')) {
    expect(res.getHeader('Cache-Control')).toBe('no-store');
  }
  return JSON.parse(String(body)) as unknown;
}

const companyRoutes = (server: Express) =>
  (server.locals.routes as RouteInfo[]).filter((route) => route.path.startsWith('/companies'));

it.each([undefined, 'false', '1', 'TRUE'])('registers no company routes for %s', async (flag) => {
  const server = app(flag);
  expect(companyRoutes(server)).toEqual([]);
  await get(server, ADDRESS, 404);
  await get(server, `${ADDRESS}/logo`, 404);
});

it('adds only four public reads and describes them in the API document', () => {
  const routes = companyRoutes(app('true'));
  expect(routes).toEqual([
    { method: 'get', path: '/companies/:slug', access: 'public' },
    { method: 'get', path: '/companies/:slug/logo', access: 'public' },
    { method: 'get', path: '/companies/:slug/icon', access: 'public' },
    { method: 'get', path: '/companies/:slug/sign-in', access: 'public' },
  ]);
  expect(buildApiDocument(routes).problems).toEqual([]);
});

it('shows only the name, colours and picture versions, with each picture read separately', async () => {
  const server = app('true');
  const page = await get(server, ADDRESS, 200);
  expect(page).toEqual({
    name: 'Green Hill',
    look: LOOK,
    logo: { version },
    icon: { version: iconVersion },
    signIn: { version: photoVersion },
  });
  const logo = await get(server, `${ADDRESS}/logo`, 200);
  expect(logo).toEqual({ version, contentType: 'image/png', data: LOGO.toString('base64') });
  expect(await get(server, ADDRESS + '/icon', 200)).toEqual({
    version: iconVersion,
    contentType: 'image/png',
    data: LOGO.toString('base64'),
  });
  const photo = await get(server, `${ADDRESS}/sign-in`, 200);
  expect(photo).toEqual({
    version: photoVersion,
    contentType: 'image/jpeg',
    data: PHOTO.toString('base64'),
  });
  for (const hidden of ['background', 'admin-home', 'signIn']) {
    await get(server, `${ADDRESS}/${hidden}`, 404);
  }
});

it('keeps the signed-in organisation when its learner visits another company address', async () => {
  vi.stubEnv('COMPANY_ADDRESSES', 'true');
  const server = createApp({ db: t.db, authenticate: signedInAs({ ...PERSON, organisationId }) });
  const mine = await get(server, '/me/brand', 200);
  expect(mine).toEqual({
    name: 'Green Hill',
    look: LOOK,
    logo: { version },
    icon: { version: iconVersion },
    background: { version: expect.any(String) },
    signIn: { version: photoVersion },
    adminHome: { version: expect.any(String) },
    theme: null,
  });
  const other = await get(server, '/companies/blue-lake', 200);
  expect(other).toEqual({ name: 'Blue Lake', look: null, logo: null, icon: null, signIn: null });
  expect(await get(server, '/me/brand', 200)).toEqual(mine);
});

it('keeps a second company with no branding separate', async () => {
  const server = app('true');
  const page = await get(server, '/companies/blue-lake', 200);
  expect(page).toEqual({ name: 'Blue Lake', look: null, logo: null, icon: null, signIn: null });
  await get(server, '/companies/blue-lake/logo', 404);
  await get(server, '/companies/blue-lake/sign-in', 404);
});

it('answers every missing, malformed or reserved address like any other missing page', async () => {
  const server = app('true');
  const missing = (path: string) => get(server, path, 404);
  const reference = await missing('/companies');
  expect(ErrorBody.parse(reference).error.code).toBe('not_found');
  const slugs = [
    'absent',
    'hidden-grove',
    'admin',
    'bad_name',
    'a%2Fb',
    '%E0%A4%A',
    'x'.repeat(80),
  ];
  for (const slug of slugs) {
    for (const suffix of ['', '/logo', '/icon', '/sign-in']) {
      const res = await missing(`/companies/${slug}${suffix}`);
      expect(res).toEqual(reference);
    }
  }
  expect(await missing('/companies/blue-lake/logo')).toEqual(reference);
  expect(await missing('/companies/blue-lake/sign-in')).toEqual(reference);
});

it('hides a closed company’s pictures as if the company were not there', async () => {
  const server = app('true');
  const closed = await t.db
    .insert(schema.organisations)
    .values({ name: 'Old Mill', slug: 'old-mill', closedAt: new Date() })
    .returning();
  await t.db
    .insert(schema.signInPictures)
    .values({ organisationId: closed[0].id, bytes: PHOTO, contentType: 'image/jpeg' });
  const reference = await get(server, '/companies/absent/sign-in', 404);
  for (const suffix of ['', '/logo', '/icon', '/sign-in']) {
    expect(await get(server, `/companies/old-mill${suffix}`, 404)).toEqual(reference);
  }
});

it('rejects malformed and reserved names before opening the database', async () => {
  vi.stubEnv('COMPANY_ADDRESSES', 'true');
  const server = createApp();
  await get(server, '/companies/admin', 404);
  await get(server, '/companies/bad_name/logo', 404);
  await get(server, ADDRESS, 500);
});

it('still answers a real company after a stranger has tried many names', async () => {
  const server = app('true');
  for (let i = 0; i < 300; i++) {
    await get(server, `/companies/guess-${i}`, 404);
  }
  await get(server, ADDRESS, 200);
});

it('says that a company has its own sign-in only where Google is set up', async () => {
  await t.db.insert(schema.signInServices).values({ alias: 'sso-green-hill', organisationId });
  expect(await get(app('true'), ADDRESS, 200)).not.toHaveProperty('ownSignIn');
  vi.stubEnv('GOOGLE_CLIENT_ID', 'client');
  vi.stubEnv('GOOGLE_CLIENT_SECRET', 'secret');
  expect(await get(app('true'), ADDRESS, 200)).toHaveProperty('ownSignIn', true);
});

it('says the language of a company only where one was chosen', async () => {
  expect(await get(app('true'), ADDRESS, 200)).not.toHaveProperty('language');
  await t.db
    .update(schema.organisations)
    .set({ language: 'es' })
    .where(eq(schema.organisations.id, organisationId));
  expect(await get(app('true'), ADDRESS, 200)).toHaveProperty('language', 'es');
});
