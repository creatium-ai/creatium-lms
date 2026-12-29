import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { schema } from '@open-lms/db';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';

const PATH = '/admin/course-emails';
const OFF = { enabled: false, problem: null, notSent: 0, unsure: 0 };
const mailer = { configured: true, send: vi.fn() } as const;

let world: World;
let admin: Actor;

beforeAll(async () => {
  world = await openWorld({ invites: { mailer, webOrigin: 'https://learn.example.test' } });
  admin = await world.actor(['it_admin']);
});
afterAll(() => world.close());
beforeEach(() => world.db.delete(schema.courseEmailSettings));

describe('the switch for emails about new courses', () => {
  it('is for those who manage the platform', async () => {
    await request(world.server).get(PATH).expect(401);
    for (const caller of [await world.actor(), await world.actor(['manager'])]) {
      expect((await caller.call('get', PATH)).status).toBe(403);
      expect((await caller.call('put', PATH, { enabled: true })).status).toBe(403);
    }
  });

  it('is off until turned on, for one company', async () => {
    expect((await admin.call('get', PATH)).body).toEqual(OFF);
    const on = { ...OFF, enabled: true };
    expect((await admin.call('put', PATH, { enabled: true })).body).toEqual(on);
    expect((await admin.call('get', PATH)).body).toEqual(on);
    const other = await world.actor(['it_admin'], world.otherOrg);
    expect((await other.call('get', PATH)).body).toEqual(OFF);
    expect((await admin.call('put', PATH, { enabled: false })).body).toEqual(OFF);
  });

  it('takes nothing else', async () => {
    const more = { enabled: true, organisationId: world.otherOrg };
    for (const body of [{}, { enabled: 'yes' }, more]) {
      expect((await admin.call('put', PATH, body)).status).toBe(400);
    }
  });

  it('comes with how many people did not get their email', async () => {
    const row = { organisationId: world.org, userId: admin.id, kind: 'course_assigned', key: 'k' };
    await world.db.insert(schema.mailQueue).values(
      (['failed', 'unsure'] as const).map((state) => ({
        ...row,
        key: state,
        state,
        endedAt: new Date(),
      })),
    );
    expect((await admin.call('get', PATH)).body).toMatchObject({ notSent: 1, unsure: 1 });
  });

  it.each([
    ['no_email', {}],
    ['no_web_address', { mailer, webOrigin: undefined }],
  ])('cannot be turned on with %s, but can be turned off', async (problem, invites) => {
    const without = await openWorld({ invites });
    try {
      const caller = await without.actor(['it_admin']);
      expect((await caller.call('get', PATH)).body).toMatchObject({ problem });
      const refused = await caller.call('put', PATH, { enabled: true });
      expect(refused.status).toBe(409);
      expect((refused.body as { error: unknown }).error).toMatchObject({
        details: [{ path: 'problem', message: problem }],
      });
      expect((await caller.call('put', PATH, { enabled: false })).status).toBe(200);
    } finally {
      await without.close();
    }
  });
});
