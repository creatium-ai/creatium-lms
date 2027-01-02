import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { REMINDER_LIMITS } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';

const PATH = '/admin/reminders';
const BODY = {
  enabled: false,
  managers: false,
  completions: false,
  daysBefore: [7, 1],
  daysAfter: [1, 7],
};
const OFF = { ...BODY, problem: null, notSent: 0, unsure: 0 };
const mailer = { configured: true, send: vi.fn() } as const;

let world: World;
let admin: Actor;

beforeAll(async () => {
  world = await openWorld({ invites: { mailer, webOrigin: 'https://learn.example.test' } });
  admin = await world.actor(['it_admin']);
});
afterAll(() => world.close());
beforeEach(async () => {
  await world.db.delete(schema.dueReminderSettings);
  await world.db.delete(schema.mailQueue);
});

describe('the settings of the reminders', () => {
  it('are for those who manage the platform', async () => {
    await request(world.server).get(PATH).expect(401);
    for (const caller of [await world.actor(), await world.actor(['manager'])]) {
      expect((await caller.call('get', PATH)).status).toBe(403);
      const both = { ...BODY, enabled: true, managers: true };
      expect((await caller.call('put', PATH, both)).status).toBe(403);
    }
  });

  it('are off until turned on, for one company', async () => {
    expect((await admin.call('get', PATH)).body).toEqual(OFF);
    const wanted = {
      enabled: true,
      managers: true,
      completions: true,
      daysBefore: [1, 14],
      daysAfter: [],
    };
    const on = { ...OFF, ...wanted, daysBefore: [14, 1] };
    expect((await admin.call('put', PATH, wanted)).body).toEqual(on);
    expect((await admin.call('get', PATH)).body).toEqual(on);
    const other = await world.actor(['it_admin'], world.otherOrg);
    expect((await other.call('get', PATH)).body).toEqual(OFF);
  });

  it('keeps the manager choice and days when all reminders are turned off', async () => {
    const both = { ...BODY, enabled: true, managers: true, daysAfter: [3] };
    expect((await admin.call('put', PATH, both)).status).toBe(200);
    const stopped = { ...both, enabled: false };
    expect((await admin.call('put', PATH, { ...stopped, was: both })).body).toMatchObject(stopped);
    expect((await admin.call('get', PATH)).body).toMatchObject(stopped);
  });
});

describe('the reminder fields', () => {
  it('take the days from 1 to 60, three before and three after, each once', async () => {
    const wrong = [
      {},
      { enabled: true },
      { ...BODY, enabled: 'yes' },
      { ...BODY, managers: 'yes' },
      { ...BODY, completions: 'yes' },
      { ...BODY, completions: undefined },
      { enabled: true, daysBefore: [7], daysAfter: [] },
      { ...BODY, organisationId: world.otherOrg },
      { ...BODY, daysBefore: [0] },
      { ...BODY, daysBefore: [1.5] },
      { ...BODY, daysAfter: [61] },
      { ...BODY, daysAfter: [1, 2, 3, 4] },
      { ...BODY, daysAfter: [7, 7] },
      { ...BODY, daysBefore: [], daysAfter: [] },
      { ...BODY, was: { enabled: true } },
      { ...BODY, was: { enabled: true, daysBefore: [7], daysAfter: [] } },
    ];
    for (const body of wrong) {
      expect((await admin.call('put', PATH, body)).status).toBe(400);
    }
    const most = { ...BODY, daysBefore: [60, 2, 1], daysAfter: [1, 2, 60] };
    expect((await admin.call('put', PATH, most)).body).toMatchObject(most);
    expect(REMINDER_LIMITS).toEqual({
      day: schema.MAX_REMINDER_DAY,
      reminders: schema.MAX_REMINDERS,
    });
  });
});

describe('a page that shows what no longer stands', () => {
  it('saves nothing', async () => {
    const on = { ...BODY, enabled: true };
    const first = await admin.call('put', PATH, { ...on, was: BODY });
    expect(first.status).toBe(200);
    await admin.call('put', PATH, { ...BODY, was: on });
    const late = await admin.call('put', PATH, { ...on, daysBefore: [14, 7, 1], was: on });
    expect(late.status).toBe(409);
    expect((late.body as { error: unknown }).error).toMatchObject({ details: [{ path: 'was' }] });
    expect((await admin.call('get', PATH)).body).toEqual(OFF);
  });

  it('cannot overwrite a change to just the manager switch', async () => {
    const other = await world.actor(['it_admin']);
    const on = { ...BODY, enabled: true };
    const both = { ...on, managers: true };
    expect((await admin.call('put', PATH, on)).status).toBe(200);
    expect((await other.call('put', PATH, { ...both, was: on })).status).toBe(200);
    const late = await admin.call('put', PATH, { ...on, daysAfter: [3], was: on });
    expect(late.status).toBe(409);
    expect((late.body as { error: unknown }).error).toMatchObject({ details: [{ path: 'was' }] });
    expect((await admin.call('get', PATH)).body).toMatchObject(both);
  });

  it('cannot overwrite a change to just the emails about who finished', async () => {
    const on = { ...BODY, enabled: true };
    const withFinished = { ...on, completions: true };
    expect((await admin.call('put', PATH, { ...on, was: BODY })).status).toBe(200);
    expect((await admin.call('put', PATH, { ...withFinished, was: on })).status).toBe(200);
    const late = await admin.call('put', PATH, { ...on, managers: true, was: on });
    expect(late.status).toBe(409);
    expect((await admin.call('get', PATH)).body).toMatchObject(withFinished);
  });

  it('saves only one of two changes sent at the same time', async () => {
    const other = await world.actor(['it_admin']);
    const on = { ...BODY, enabled: true };
    expect((await admin.call('put', PATH, on)).status).toBe(200);
    const both = { ...on, managers: true };
    const changedDays = { ...on, daysBefore: [1] };
    const replies = await Promise.all([
      admin.call('put', PATH, { ...both, was: on }),
      other.call('put', PATH, { ...changedDays, was: on }),
    ]);
    expect(replies.map(({ status }) => status).sort()).toEqual([200, 409]);
    const saved = replies[0].status === 200 ? both : changedDays;
    expect((await admin.call('get', PATH)).body).toMatchObject(saved);
  });
});

describe('reminder delivery', () => {
  it('counts each person once per outcome across learner and manager reminders', async () => {
    const row = { organisationId: world.org, userId: admin.id, endedAt: new Date() };
    const manager = await world.actor(['manager']);
    const learner = await world.actor();
    await world.db.insert(schema.mailQueue).values([
      { ...row, kind: 'course_due', key: 'one', state: 'failed' },
      { ...row, kind: 'course_assigned', key: 'two', state: 'unsure' },
      { ...row, kind: 'team_late', key: 'three', state: 'failed' },
      { ...row, kind: 'team_late', key: 'four', userId: manager.id, state: 'failed' },
      { ...row, kind: 'team_late', key: 'five', userId: manager.id, state: 'unsure' },
      { ...row, kind: 'team_finished', key: 'seven', userId: manager.id, state: 'failed' },
      { ...row, kind: 'course_due', key: 'six', userId: learner.id, state: 'failed' },
    ]);
    expect((await admin.call('get', PATH)).body).toMatchObject({ notSent: 3, unsure: 1 });
    const other = await world.actor(['it_admin'], world.otherOrg);
    expect((await other.call('get', PATH)).body).toEqual(OFF);
  });

  it.each([
    ['no_email', {}],
    ['no_web_address', { mailer, webOrigin: undefined }],
  ])('allows either switch to be turned off with %s', async (problem, invites) => {
    const without = await openWorld({ invites });
    try {
      const caller = await without.actor(['it_admin']);
      expect((await caller.call('get', PATH)).body).toMatchObject({ problem });
      const refused = await caller.call('put', PATH, { ...BODY, enabled: true });
      expect(refused.status).toBe(409);
      expect((refused.body as { error: unknown }).error).toMatchObject({
        details: [{ path: 'problem', message: problem }],
      });
      await without.db.insert(schema.dueReminderSettings).values({
        organisationId: without.org,
        enabled: true,
        managersSince: new Date(),
        completionsSince: new Date(),
        daysBefore: [7, 1],
        daysAfter: [1, 7],
      });
      const on = { ...BODY, enabled: true };
      const edited = await caller.call('put', PATH, { ...on, daysAfter: [3] });
      expect(edited.status).toBe(409);
      const late = await caller.call('put', PATH, { ...on, managers: true });
      expect(late.body).toMatchObject({ ...on, managers: true, problem });
      expect((await caller.call('put', PATH, { ...on, completions: true })).status).toBe(409);
      const off = await caller.call('put', PATH, { ...on, daysBefore: [1, 7] });
      expect(off.body).toMatchObject({ ...on, problem });
      expect((await caller.call('put', PATH, { ...on, managers: true })).status).toBe(409);
      expect((await caller.call('put', PATH, BODY)).body).toMatchObject(BODY);
    } finally {
      await without.close();
    }
  });
});
