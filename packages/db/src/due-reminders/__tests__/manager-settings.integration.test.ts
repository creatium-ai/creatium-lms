import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { pageOf } from '../../__tests__/audit-log.js';
import { policy, seedActor } from '../../__tests__/people.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import { type PeopleActor } from '../../people/types.js';
import { dueReminderSettings, mailQueue } from '../../schema.js';
import { findReminderSettings, saveReminderSettings, type ReminderSettings } from '../settings.js';
import { remindersOn } from './world.js';

const ON = {
  enabled: true,
  managers: false,
  completions: false,
  daysBefore: [7, 1],
  daysAfter: [1, 7],
};
const BOTH = { ...ON, managers: true };
const FINISHED = { ...ON, completions: true };

let t: OpenTestDb;
let org: string;
let admin: PeopleActor;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  await t.db.delete(mailQueue);
  org = await seedOrganisation(t.db);
  admin = await seedActor(t.db, org, 'it_admin');
});
const save = (to: ReminderSettings, was?: ReminderSettings) =>
  saveReminderSettings(t.db, admin, policy('roles'), { to, was });
const find = () => findReminderSettings(t.db, org);

describe('emails to managers', () => {
  it('start off even when reminders are already on, and a change of their own is recorded once', async () => {
    await remindersOn(t.db, org);
    expect(await find()).toEqual(ON);
    await save(BOTH);
    await save(BOTH);
    expect(await find()).toEqual(BOTH);
    expect((await pageOf(t.db, org)).events).toMatchObject([
      {
        action: 'reminders.changed',
        details: { reminders: 'on', managerEmails: 'on', completionEmails: 'off' },
      },
    ]);
  });

  it('start today when either switch is turned on, but keep their start when the days change', async () => {
    const here = eq(dueReminderSettings.organisationId, org);
    const since = async () =>
      (await t.db.select().from(dueReminderSettings).where(here))[0].managersSince;
    await save(ON);
    await save(BOTH);
    expect((await since())?.getTime()).toBeGreaterThan(Date.now() - 60_000);
    const old = new Date('2020-01-01');
    await t.db.update(dueReminderSettings).set({ managersSince: old }).where(here);
    await save({ ...BOTH, daysAfter: [3] });
    expect(await since()).toEqual(old);
    await save({ ...BOTH, enabled: false });
    expect(await find()).toEqual({ ...BOTH, enabled: false });
    expect(await since()).toEqual(old);
    await save(BOTH);
    expect((await since())?.getTime()).toBeGreaterThan(Date.now() - 60_000);
  });
});

it.each([ON, { ...BOTH, enabled: false }])('drops waiting manager mail with %o', async (to) => {
  await save(BOTH);
  const row = { organisationId: org, userId: admin.id, kind: 'team_late' };
  await t.db.insert(mailQueue).values([
    { ...row, key: 'waiting' },
    { ...row, key: 'held', held: true },
    { ...row, key: 'sending', state: 'sending', claim: crypto.randomUUID() },
    { ...row, key: 'sent', state: 'sent', endedAt: new Date() },
    { ...row, key: 'learner', kind: 'course_due' },
  ]);
  await save(to);
  expect(await find()).toEqual(to);
  const rows = await t.db.select({ key: mailQueue.key }).from(mailQueue);
  expect(rows.map(({ key }) => key).sort()).toEqual(to.enabled ? ['learner', 'sent'] : ['sent']);
});

it('rejects an older change that would undo the choice about managers', async () => {
  await save(ON);
  await save(BOTH);
  expect(await save({ ...ON, daysBefore: [14, 7, 1] }, ON)).toBe('changed_meanwhile');
  expect(await find()).toEqual(BOTH);
});

describe('emails about who finished', () => {
  it('are a choice of their own, recorded, and start when they are turned on', async () => {
    await save(BOTH);
    await save({ ...BOTH, completions: true });
    expect(await find()).toEqual({ ...BOTH, completions: true });
    expect((await pageOf(t.db, org)).events[0]).toMatchObject({
      details: { reminders: 'on', managerEmails: 'on', completionEmails: 'on' },
    });
    const here = eq(dueReminderSettings.organisationId, org);
    const old = new Date('2020-01-01');
    await t.db.update(dueReminderSettings).set({ managersSince: old }).where(here);
    await t.db.update(dueReminderSettings).set({ completionsSince: old }).where(here);
    await save({ ...FINISHED, daysAfter: [3] });
    expect(await t.db.select().from(dueReminderSettings).where(here)).toMatchObject([
      { managersSince: null, completionsSince: old },
    ]);
  });

  it.each([ON, { ...FINISHED, enabled: false }])('are dropped alone with %o', async (to) => {
    await save({ ...BOTH, completions: true });
    const row = { organisationId: org, userId: admin.id };
    await t.db.insert(mailQueue).values([
      { ...row, kind: 'team_finished', key: 'finished' },
      { ...row, kind: 'team_late', key: 'late' },
    ]);
    await save({ ...to, managers: true });
    const rows = await t.db.select({ key: mailQueue.key }).from(mailQueue);
    expect(rows).toEqual(to.enabled ? [{ key: 'late' }] : []);
  });
});
