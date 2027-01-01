import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { BADGE_LIMITS } from '@open-lms/contracts';
import {
  openTestDb,
  seedCourse,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '@open-lms/db/testing';
import { seedPrincipal } from '../../__tests__/people.js';
import { signedInAs, testApp } from '../../__tests__/test-app.js';
import { type Principal } from '../../auth/principal.js';
import { registerBadgeRoutes } from '../badges.js';

const BADGES = '/badges';
const GIVEN = {
  name: 'First aid',
  about: 'Finished the first aid training.',
  shape: 'hexagon',
  goal: { kind: 'hand' },
};

let t: OpenTestDb;
let org: string;
let admin: Principal;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  admin = await seedPrincipal(t, org, 'it_admin');
});

const as = (who: Principal) =>
  request(testApp((api) => registerBadgeRoutes(api, () => t.db), signedInAs(who)).app);
const create = (more: object = {}, who = admin) =>
  as(who)
    .post(BADGES)
    .send({ ...GIVEN, key: randomUUID(), ...more });
const change = (id: string, body: object) =>
  as(admin)
    .put(`${BADGES}/${id}`)
    .send({ ...GIVEN, active: true, ...body });
const holder = (id: string, userId: string) => `${BADGES}/${id}/people/${userId}`;
const mine = async (who: Principal) => (await as(who).get('/me/badges').expect(200)).body.items;
/** The parts of the request that an error names. */
const paths = ({ body }: request.Response): string[] =>
  (body.error.details ?? []).map(({ path }: { path: string }) => path);

describe('the badges of a company', () => {
  it('are made, listed, changed and deleted', async () => {
    const course = await seedCourse(t.db, org, { title: 'First aid at work' });
    const { body: made } = await create().expect(201);
    expect(made).toEqual({
      ...{ ...GIVEN, id: expect.any(String), active: true },
      ...{ revision: 0, people: 0, picture: null },
    });
    const goal = { kind: 'course', id: course };
    const { body } = await change(made.id, { goal, revision: 0 }).expect(200);
    expect(body).toMatchObject({ goal: { ...goal, title: 'First aid at work' }, revision: 1 });
    expect((await as(admin).get(BADGES).expect(200)).body).toEqual({ items: [body] });
    expect((await as(admin).get(`${BADGES}/${made.id}`).expect(200)).body).toEqual(body);
    await as(admin).delete(`${BADGES}/${made.id}`).query({ revision: 1 }).expect(204);
    await as(admin).get(`${BADGES}/${made.id}`).expect(404);
  });

  it('have a picture of the company, and refuse what is not a small PNG or JPEG', async () => {
    const draw = (edge: number) =>
      sharp({ create: { width: edge, height: 8, channels: 3, background: '#7A1F3D' } });
    const sent = (bytes: Buffer, contentType = 'image/png') => ({
      picture: { contentType, data: bytes.toString('base64') },
    });
    const png = await draw(8).png().toBuffer();
    const { body: made } = await create(sent(png)).expect(201);
    const read = `/me/badge-pictures/${made.picture.version}`;
    const learner = await seedPrincipal(t, org);
    expect((await as(learner).get(read).expect(200)).body).toEqual({
      ...made.picture,
      ...sent(png).picture,
    });
    const stranger = await seedPrincipal(t, await seedOrganisation(t.db));
    await as(stranger).get(read).expect(404);

    await create(sent(png, 'image/jpeg')).expect(400);
    await create(sent(await draw(8).webp().toBuffer(), 'image/webp')).expect(400);
    await create(sent(await draw(513).png().toBuffer())).expect(400);
    await create(sent(png.subarray(0, 20))).expect(400);
    await create(sent(Buffer.alloc(192 * 1024 + 1))).expect(400);
    await create(sent(await draw(8).jpeg().toBuffer(), 'image/jpeg')).expect(201);
  });

  it('say what stands in the way', async () => {
    const key = randomUUID();
    const { body: made } = await create({ key }).expect(201);
    expect(paths(await create({ key, name: 'Other' }).expect(409))).toEqual(['body.key']);
    expect(paths(await change(made.id, { revision: 7 }).expect(409))).toEqual(['body.revision']);
    const goal = { kind: 'path', id: randomUUID() };
    expect(paths(await create({ goal }).expect(409))).toEqual(['body.goal']);
    await create({ goal: { kind: 'skill', id: randomUUID() } }).expect(400);
    for (let at = 1; at < BADGE_LIMITS.badges; at++) {
      await create().expect(201);
    }
    expect(paths(await create().expect(409))).toEqual(['limit']);
  });

  it('are given by hand and taken back, and seen by whoever has them', async () => {
    const learner = await seedPrincipal(t, org);
    const { body: badge } = await create().expect(201);
    await as(admin).put(holder(badge.id, learner.id)).expect(204);
    expect(await mine(learner)).toEqual([
      {
        ...{ id: expect.any(String), name: GIVEN.name, about: GIVEN.about, shape: GIVEN.shape },
        givenAt: expect.any(String),
        picture: null,
        earnedBy: null,
        pageKey: null,
      },
    ]);
    expect(await mine(admin)).toEqual([]);
    const { body: people } = await as(admin).get(`${BADGES}/${badge.id}/people`).expect(200);
    expect(people).toMatchObject({
      items: [{ id: learner.id, byHand: true }],
      nextCursor: null,
      total: 1,
    });
    await as(admin).delete(holder(badge.id, learner.id)).expect(204);
    expect(await mine(learner)).toEqual([]);
    const gone = as(admin).delete(`${BADGES}/${badge.id}`).query({ revision: 0 });
    expect(paths(await gone.expect(409))).toEqual(['people']);
    await change(badge.id, { active: false, revision: 0 }).expect(200);
    expect(paths(await as(admin).put(holder(badge.id, learner.id)).expect(409))).toEqual([
      'active',
    ]);
  });

  it('are closed to everybody who may not change the company settings', async () => {
    const { body: made } = await create().expect(201);
    for (const role of ['manager', 'author', 'auditor'] as const) {
      const who = await seedPrincipal(t, org, role);
      await as(who).get(BADGES).expect(403);
      await create({}, who).expect(403);
      await as(who).get(`${BADGES}/${made.id}/people`).expect(403);
      await as(who).put(holder(made.id, who.id)).expect(403);
      await as(who).delete(holder(made.id, who.id)).expect(403);
      await as(who).delete(`${BADGES}/${made.id}`).query({ revision: 0 }).expect(403);
    }
  });

  it('are not there for another company, nor are its people', async () => {
    const { body: made } = await create().expect(201);
    const other = await seedOrganisation(t.db);
    const stranger = await seedPrincipal(t, other, 'it_admin');
    await as(stranger).get(`${BADGES}/${made.id}`).expect(404);
    await as(stranger).get(`${BADGES}/${made.id}/people`).expect(404);
    await as(stranger).put(holder(made.id, stranger.id)).expect(404);
    await as(admin)
      .put(holder(made.id, await seedPerson(t.db, other)))
      .expect(404);
  });
});
