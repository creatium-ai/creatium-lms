import { randomBytes, randomUUID } from 'node:crypto';
import sharp from 'sharp';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { saveBrandLook, saveBrandPicture, schema } from '@open-lms/db';
import { openTestDb, seedBadge, seedOrganisation, type OpenTestDb } from '@open-lms/db/testing';
import { eq } from 'drizzle-orm';
import { seedPrincipal } from '../../__tests__/people.js';
import { signedInAs, testApp } from '../../__tests__/test-app.js';
import { type Principal } from '../../auth/principal.js';
import { registerBadgeRoutes } from '../badges.js';

const LOOK = { mainColor: '#7A1F3D', accentColor: '#2F6FB0' };
const LOGO = Buffer.from('a made-up picture');
const COMPANY = 'Harbor Training';
const NAME = 'Riya Kept';

let t: OpenTestDb;
let org: string;
let me: Principal;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  me = await seedPrincipal(t, org);
  await t.db.update(schema.users).set({ displayName: NAME }).where(eq(schema.users.id, me.id));
  await t.db
    .update(schema.organisations)
    .set({ name: COMPANY })
    .where(eq(schema.organisations.id, org));
  await seedBadge(t.db, org, { heldBy: [me.id] });
});

const as = (who: Principal) =>
  request(testApp((api) => registerBadgeRoutes(api, () => t.db), signedInAs(who)).app);
/** Nobody is signed in: whoever asks for a sign-in here gets an error. */
const visitor = () =>
  testApp(
    (api) => registerBadgeRoutes(api, () => t.db),
    () => Promise.reject(new Error('a visitor was asked to sign in')),
  ).app;
const mine = async () => (await as(me).get('/me/badges').expect(200)).body.items.at(-1);
const pageOf = (id: string) => `/me/badges/${id}/page`;
const turnOn = async (): Promise<string> =>
  (
    await as(me)
      .post(pageOf((await mine()).id))
      .expect(200)
  ).body.pageKey;
const publicOf = (key: string) => `/public/badges/${key}`;
const newKey = () => randomBytes(32).toString('base64url');
const errorOf = ({ status, body }: request.Response) => ({
  status,
  code: body.error.code,
  message: body.error.message,
});

describe('the public page of a badge', () => {
  it('opens for anyone once its owner turned it on, without an email or an id', async () => {
    const key = await turnOn();
    expect((await mine()).pageKey).toBe(key);
    const res = await request(visitor()).get(publicOf(key)).expect(200);
    expect(res.headers['cache-control']).toBe('private, no-store');
    expect(res.body).toEqual({
      name: 'First aid',
      about: 'Finished the first aid training.',
      shape: 'shield',
      picture: null,
      person: NAME,
      company: COMPANY,
      look: null,
      logo: null,
      givenOn: new Date().toISOString().slice(0, 10),
    });
    for (const secret of [me.email, me.id, org]) {
      expect(res.text).not.toContain(secret);
    }
  });

  it('shows the colors and the logo of the company', async () => {
    const actor = { id: me.id, organisationId: org, requestId: 'req-1' };
    await saveBrandLook(t.db, actor, LOOK);
    await saveBrandPicture(t.db, actor, 'logo', { contentType: 'image/png', bytes: LOGO });
    const key = await turnOn();
    const { body } = await request(visitor()).get(publicOf(key)).expect(200);
    expect(body).toMatchObject({ look: LOOK, logo: { version: expect.any(String) } });
    const logo = await request(visitor())
      .get(`${publicOf(key)}/logo`)
      .expect(200);
    expect(logo.body).toMatchObject({ contentType: 'image/png', data: LOGO.toString('base64') });
  });

  it('shows the own picture of the badge, and it goes with the page', async () => {
    const bytes = await sharp({
      create: { width: 8, height: 8, channels: 3, background: LOOK.mainColor },
    })
      .png()
      .toBuffer();
    const badgeId = await seedBadge(t.db, org, { name: 'Own', heldBy: [me.id], picture: bytes });
    const { body: list } = await as(me).get('/me/badges').expect(200);
    const { id } = list.items.find(({ name }: { name: string }) => name === 'Own');
    const { pageKey: key } = (await as(me).post(pageOf(id)).expect(200)).body;
    const { body } = await request(visitor()).get(publicOf(key)).expect(200);
    const picture = `${publicOf(key)}/picture`;
    const shown = await request(visitor()).get(picture).expect(200);
    expect(shown.body).toEqual({
      ...body.picture,
      contentType: 'image/png',
      data: bytes.toString('base64'),
    });
    expect(shown.text).not.toContain(badgeId);
    await request(visitor())
      .get(`${publicOf(await turnOn())}/picture`)
      .expect(404);
    await as(me).delete(pageOf(id)).expect(204);
    await request(visitor()).get(picture).expect(404);
  });

  it('has one answer for a page that was turned off, never was, or cannot be', async () => {
    const key = await turnOn();
    await as(me)
      .delete(pageOf((await mine()).id))
      .expect(204);
    const same = { status: 404, code: 'not_found', message: 'Not found' };
    for (const address of [key, newKey(), 'none', '%00', `${key}x`]) {
      expect(errorOf(await request(visitor()).get(publicOf(address)))).toEqual(same);
      expect(errorOf(await request(visitor()).get(`${publicOf(address)}/logo`))).toEqual(same);
    }
  });

  it('is for its owner alone to turn on and off', async () => {
    const { id } = await mine();
    const other = await seedPrincipal(t, org, 'it_admin');
    for (const wrong of [as(other).post(pageOf(id)), as(other).delete(pageOf(id))]) {
      await wrong.expect(404);
    }
    await as(me).post(pageOf(randomUUID())).expect(404);
    expect((await mine()).pageKey).toBeNull();
  });

  it('asks for a name first', async () => {
    await t.db.update(schema.users).set({ displayName: null }).where(eq(schema.users.id, me.id));
    const { body } = await as(me)
      .post(pageOf((await mine()).id))
      .expect(409);
    expect(body.error.details).toMatchObject([{ path: 'name' }]);
  });

  it('stops whoever tries addresses, and still opens the ones that work', async () => {
    const key = await turnOn();
    const app = visitor();
    const statuses: number[] = [];
    for (let at = 0; at < 61; at++) {
      statuses.push((await request(app).get(publicOf(newKey()))).status);
    }
    expect(statuses.slice(0, 60).every((status) => status === 404)).toBe(true);
    const last = await request(app).get(publicOf(newKey())).expect(429);
    expect(Number(last.headers['retry-after'])).toBeGreaterThan(0);
    await request(app).get(publicOf(key)).expect(200);
  });
});
