import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';

const MINE = '/me/language';
const COMPANY = '/admin/language';

let world: World;
let admin: Actor;

beforeAll(async () => {
  world = await openWorld();
  admin = await world.actor(['it_admin']);
});
afterAll(() => world.close());

describe('the language of the pages', () => {
  it('is for who is signed in', async () => {
    await request(world.server).get(MINE).expect(401);
    await request(world.server).put(MINE).send({ language: 'es' }).expect(401);
    await request(world.server).put(COMPANY).send({ language: 'es' }).expect(401);
  });

  it('is what the person chose, beside that of the company', async () => {
    const learner = await world.actor();
    expect((await learner.call('get', MINE)).body).toEqual({ own: null, company: null });
    const mine = await learner.call('put', MINE, { language: 'es' });
    expect([mine.status, mine.body]).toEqual([200, { own: 'es', company: null }]);
    expect((await admin.call('put', COMPANY, { language: 'es' })).body).toEqual({
      own: null,
      company: 'es',
    });
    expect((await learner.call('put', MINE, { language: null })).body).toEqual({
      own: null,
      company: 'es',
    });
    const other = await world.actor(['it_admin'], world.otherOrg);
    expect((await other.call('get', MINE)).body).toEqual({ own: null, company: null });
  });

  it('is changed for the company by those who manage the platform', async () => {
    for (const caller of [await world.actor(), await world.actor(['manager'])]) {
      expect((await caller.call('put', COMPANY, { language: 'en' })).status).toBe(403);
    }
  });

  it.each([{}, { language: 'xx' }, { language: 'es', userId: 'x' }])(
    'takes no %j',
    async (body) => {
      expect((await admin.call('put', MINE, body)).status).toBe(400);
      expect((await admin.call('put', COMPANY, body)).status).toBe(400);
    },
  );

  it('always has a language for the company', async () => {
    expect((await admin.call('put', COMPANY, { language: null })).status).toBe(400);
  });
});
