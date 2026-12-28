import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AiCoach, ErrorBody } from '@open-lms/contracts';
import { openTestDb, seedOrganisation, type OpenTestDb } from '@open-lms/db/testing';
import { type Principal } from '../../auth/principal.js';
import { auditAbout, seedPrincipal } from '../../__tests__/people.js';
import { signedInAs, testApp } from '../../__tests__/test-app.js';
import { registerAiCoachRoutes } from '../ai-coach.js';

const START = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const picture = (last: number) => ({
  contentType: 'image/png',
  data: Buffer.from([...START, last]).toString('base64'),
});
const [FIRST, THEIRS, OURS] = [picture(1), picture(2), picture(3)];

let t: OpenTestDb;
let org: string;
let ada: Principal;
let bea: Principal;

const PATH = '/admin/ai-coach/picture';
const as = (principal: Principal) =>
  request(testApp((api) => registerAiCoachRoutes(api, () => t.db), signedInAs(principal)).app);
const replace = (who: Principal, body: object, seenPicture?: string) =>
  as(who).put(PATH).query({ seenPicture }).send(body);
const remove = (who: Principal, seenPicture?: string) =>
  as(who).delete(PATH).query({ seenPicture });
const now = async () => AiCoach.parse((await as(ada).get('/me/ai-coach')).body).picture;
const shown = async () => (await now())?.version ?? 'none';
const inUse = async () => (await as(ada).get('/me/ai-coach/picture')).body.data as string;
const changes = async () => (await auditAbout(t, org)).length;

beforeAll(async () => {
  t = await openTestDb();
});
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  ada = await seedPrincipal(t, org, 'admin');
  bea = await seedPrincipal(t, org, 'admin');
});
afterAll(() => t.close());

describe('the picture of the coach, changed by two admins', () => {
  it.each([
    ['replace', (seen: string) => replace(ada, OURS, seen)],
    ['remove', (seen: string) => remove(ada, seen)],
  ])('who %s one they never saw are told, and it stays', async (_, act) => {
    await replace(ada, FIRST);
    const seen = await shown();
    await replace(bea, THEIRS, seen);
    const before = await changes();
    const refused = await act(seen);
    expect(refused.status).toBe(409);
    expect(ErrorBody.parse(refused.body).error).toMatchObject({
      code: 'conflict',
      details: [{ path: 'picture' }],
    });
    expect(await inUse()).toBe(THEIRS.data);
    expect(await changes()).toBe(before);
  });

  it('is told, too, when there was none before, and when it was removed', async () => {
    await replace(bea, THEIRS, 'none');
    expect((await replace(ada, OURS, 'none')).status).toBe(409);
    const seen = await shown();
    await remove(bea, seen);
    expect((await replace(ada, OURS, seen)).status).toBe(409);
    expect(await now()).toBeNull();
  });

  it('is replaced on purpose once the new one was seen', async () => {
    await replace(bea, THEIRS, 'none');
    expect((await replace(ada, OURS, await shown())).status).toBe(200);
    expect(await inUse()).toBe(OURS.data);
    expect((await remove(ada, await shown())).status).toBe(200);
    expect(await now()).toBeNull();
  });
});

describe('the same change sent again, as after a lost answer', () => {
  it('is no conflict, and neither writes nor records anything', async () => {
    await replace(ada, OURS, 'none');
    const [version, before] = [await shown(), await changes()];
    const again = await replace(ada, OURS, 'none');
    expect(again.status).toBe(200);
    expect(AiCoach.parse(again.body).picture).toEqual({ version });
    expect(await changes()).toBe(before);

    expect((await remove(ada, version)).status).toBe(200);
    expect((await remove(ada, version)).status).toBe(200);
    expect(await changes()).toBe(before + 1);
  });
});

describe('a page that does not say what it showed', () => {
  it('replaces and removes whatever is there, as before', async () => {
    await replace(bea, THEIRS);
    expect((await replace(ada, OURS)).status).toBe(200);
    expect((await remove(bea)).status).toBe(200);
    expect(await now()).toBeNull();
  });

  it('is not one that says it wrongly', async () => {
    await replace(bea, THEIRS);
    expect((await replace(ada, OURS, 'first')).status).toBe(400);
    expect((await remove(ada, 'first')).status).toBe(400);
    expect(await inUse()).toBe(THEIRS.data);
  });
});
