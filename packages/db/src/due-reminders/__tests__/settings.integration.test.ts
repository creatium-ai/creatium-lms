import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { pageOf } from '../../__tests__/audit-log.js';
import { auditAbout, policy, seedActor } from '../../__tests__/people.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { storedDetails } from '../../audit.js';
import { dropEmail, emailFailed, emailSent, endRestoredEmails } from '../../mail-queue/index.js';
import { type PeopleActor } from '../../people/types.js';
import { dueReminderSettings, mailQueue, mailQueueLook } from '../../schema.js';
import { readDueLetter } from '../letter.js';
import { findReminderSettings, saveReminderSettings, type ReminderSettings } from '../settings.js';
import * as w from './world.js';

const AT_FIRST = { enabled: false, managers: false, daysBefore: [7, 1], daysAfter: [1, 7] };
const ON = { ...AT_FIRST, enabled: true };
const BOTH = { ...ON, managers: true };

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
const waiting = () => t.db.$count(mailQueue, eq(mailQueue.state, 'waiting'));
const give = async (inDays: number) => {
  const userId = await seedPerson(t.db, org, { status: 'active' });
  return w.giveDue(t.db, { org, userId }, inDays);
};

describe('the settings of the reminders', () => {
  it('are off until an admin turns them on, and the audit log says so', async () => {
    expect(await find()).toEqual(AT_FIRST);
    expect(await save(ON)).toBe('saved');
    expect(await find()).toEqual(ON);
    expect(await findReminderSettings(t.db, await seedOrganisation(t.db))).toEqual(AT_FIRST);
    const details = { reminders: 'on', daysBefore: ['7', '1'], daysAfter: ['1', '7'] };
    expect((await pageOf(t.db, org)).events).toMatchObject([
      { action: 'reminders.changed', details: { ...details, managerEmails: 'off' } },
    ]);
    expect(storedDetails('reminders.changed', details)).toEqual(details);
    expect(storedDetails('reminders.changed', { ...details, managerEmails: 'yes' })).toEqual({});
  });

  it('keep the days in order, also while they are off', async () => {
    await save({ ...AT_FIRST, daysBefore: [1, 14, 3], daysAfter: [] });
    expect(await find()).toEqual({ ...AT_FIRST, daysBefore: [14, 3, 1], daysAfter: [] });
  });

  it('record nothing when it was so already', async () => {
    await save(AT_FIRST);
    await save(ON);
    await save({ ...ON, daysBefore: [1, 7] });
    expect(await auditAbout(t.db, org)).toHaveLength(1);
  });

  it('are not for somebody without the right', async () => {
    admin = await seedActor(t.db, org, 'author');
    expect(await save(ON)).toBe('not_allowed');
    expect(await find()).toEqual(AT_FIRST);
  });
});

describe('the reminder days', () => {
  it.each([
    ['too many', [9, 8, 7, 6], [1]],
    ['a double', [7, 7], [1]],
    ['a day too far', [61], [1]],
    ['the day itself', [1], [0]],
    ['the wrong order', [7, 1], [7, 1]],
    ['no day at all', [], []],
  ])('cannot be %s, not even in the database', async (_why, daysBefore, daysAfter) => {
    const row = { organisationId: org, enabled: true, daysBefore, daysAfter };
    await expect(t.db.insert(dueReminderSettings).values(row)).rejects.toMatchObject({
      cause: { code: '23514' },
    });
  });
});

describe('emails to managers', () => {
  it('start off even when reminders are already on, and a change of their own is recorded once', async () => {
    await w.remindersOn(t.db, org);
    expect(await find()).toEqual(ON);
    await save(BOTH);
    await save(BOTH);
    expect(await find()).toEqual(BOTH);
    expect((await pageOf(t.db, org)).events).toMatchObject([
      { action: 'reminders.changed', details: { reminders: 'on', managerEmails: 'on' } },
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

describe('a page that was opened before a colleague changed the reminders', () => {
  const MORE_DAYS = { ...ON, daysBefore: [14, 7, 1] };

  it('does not turn on again what is off now, nor undo the days', async () => {
    await save(ON);
    await save(AT_FIRST);
    expect(await save(MORE_DAYS, ON)).toBe('changed_meanwhile');
    expect(await find()).toEqual(AT_FIRST);
    await save({ ...ON, daysAfter: [3] });
    expect(await save(MORE_DAYS, ON)).toBe('changed_meanwhile');
    expect(await find()).toEqual({ ...ON, daysAfter: [3] });
    expect(await auditAbout(t.db, org)).toHaveLength(3);
  });

  it('does not undo the choice about managers', async () => {
    await save(ON);
    await save(BOTH);
    expect(await save(MORE_DAYS, ON)).toBe('changed_meanwhile');
    expect(await find()).toEqual(BOTH);
  });

  it('saves when it shows what stands, in whatever order, or wants what stands', async () => {
    await save(ON);
    expect(await save(MORE_DAYS, { ...ON, daysBefore: [1, 7], daysAfter: [7, 1] })).toBe('saved');
    expect(await find()).toEqual(MORE_DAYS);
    expect(await save(MORE_DAYS, ON)).toBe('saved');
    expect(await auditAbout(t.db, org)).toHaveLength(2);
  });

  it('can be the first of all, before anything was saved', async () => {
    expect(await save(ON, ON)).toBe('changed_meanwhile');
    expect(await find()).toEqual(AT_FIRST);
    expect(await save(ON, AT_FIRST)).toBe('saved');
    expect(await find()).toEqual(ON);
  });
});

describe('turning them on and off', () => {
  /** The first look, an hour after they were turned on. */
  const firstLook = async () => {
    const [{ lookedAt }] = await t.db
      .select()
      .from(dueReminderSettings)
      .where(eq(dueReminderSettings.organisationId, org));
    expect(Date.now() - lookedAt.getTime()).toBeLessThan(60_000);
    return w.lookNow(t.db, org, 0);
  };

  it('tells nothing about the days before, for courses due soon or long ago', async () => {
    const [today] = [await give(7), await give(6), await give(-2), await give(-6), await give(-40)];
    await save(ON);
    expect(await firstLook()).toEqual([[today, -7]]);
  });

  it('tells nothing about the days they were off', async () => {
    await save(ON);
    await w.goBy(t.db, org, { days: 5 });
    await save(AT_FIRST);
    await give(4);
    await save(ON);
    expect(await firstLook()).toEqual([]);
  });
});

describe('turning reminders off while one is at the mail server', () => {
  const sending = async () => {
    await save(ON);
    await give(7);
    await w.look(t.db, org);
    const email = (await w.next(t.db))!;
    expect(await readDueLetter(t.db, email)).toBeDefined();
    return email;
  };

  it('counts the accepted email toward the daily limit after switching back on', async () => {
    const email = await sending();
    await save(AT_FIRST);
    await save(ON);
    await emailSent(t.db, email);
    await w.giveDue(t.db, { org, userId: email.userId }, 1);
    expect(await w.look(t.db, org)).toEqual([]);
  });

  it('drops waiting reminders and sends no retry while off', async () => {
    const email = await sending();
    await give(7);
    await w.look(t.db, org);
    expect(await waiting()).toBe(1);
    await save(AT_FIRST);
    expect(await waiting()).toBe(0);
    await emailFailed(t.db, email, { failure: 'EENVELOPE 451', is: 'later' });
    await t.db.update(mailQueue).set({ sendAt: sql`now()` });
    const retry = await w.next(t.db);
    expect(retry).toBeDefined();
    expect(await readDueLetter(t.db, retry!)).toBeUndefined();
    await dropEmail(t.db, retry!);
    expect(await w.look(t.db, org)).toEqual([]);
  });
});

it('begin again the day after a dump was put back, as those of today may have been sent', async () => {
  await save(ON);
  await endRestoredEmails(t.db);
  await w.goBy(t.db, org, { days: 2 });
  await t.db.update(mailQueueLook).set({ writtenBy: sql`'1'` });
  await endRestoredEmails(t.db);
  const userId = await seedPerson(t.db, org, { status: 'active' });
  await w.giveDue(t.db, { org, userId }, 7);
  expect(await w.lookNow(t.db, org)).toEqual([]);
  await save(AT_FIRST);
  await save(ON);
  expect(await w.lookNow(t.db, org, 0)).toEqual([]);
});
