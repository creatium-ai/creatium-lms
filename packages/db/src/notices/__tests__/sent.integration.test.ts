import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { openTestDb, seedPerson, type OpenTestDb } from '../../__tests__/test-db.js';
import * as courseMail from '../../course-emails/__tests__/world.js';
import { readCourseLetter } from '../../course-emails/letter.js';
import { COURSE_ASSIGNED } from '../../course-emails/settings.js';
import { finishedTeam } from '../../due-reminders/__tests__/finished.js';
import { monday, team } from '../../due-reminders/__tests__/managers.js';
import { companyWithReminders, look } from '../../due-reminders/__tests__/world.js';
import { readFinishedLetter } from '../../due-reminders/finished-letter.js';
import { readDueLetter } from '../../due-reminders/letter.js';
import { readManagerLetter } from '../../due-reminders/manager-letter.js';
import { COURSE_DUE, TEAM_FINISHED, TEAM_LATE } from '../../due-reminders/settings.js';
import { claimPhoneAlerts, currentPhoneAlert, registerDevice } from '../../notifications/index.js';
import * as schema from '../../schema.js';
import { choose, managerOf, readAll, twoWithDue } from './world.js';

const { courseEmailSettings, dueReminderSettings, mailQueue, notificationReceipts } = schema;

let t: OpenTestDb;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  await t.db.delete(mailQueue);
  await t.db.delete(dueReminderSettings);
  await t.db.delete(courseEmailSettings);
});

const queuedFor = async (): Promise<string[]> =>
  (await t.db.select().from(mailQueue)).map(({ userId }) => userId);

describe('due date emails', () => {
  const read = () => readAll(t.db, COURSE_DUE, (email) => readDueLetter(t.db, email));

  it('are not added for who turned them off, and are for everybody else', async () => {
    const { org } = await companyWithReminders(t.db);
    const { quiet, other } = await twoWithDue(t.db, org);
    await choose(t.db, { org, userId: quiet }, 'course_due', false);
    await look(t.db, org);
    expect(await queuedFor()).toEqual([other]);
    expect(await read()).toEqual([[other, true]]);
  });

  it('say nothing to who turned them off while one waited', async () => {
    const { org } = await companyWithReminders(t.db);
    const { quiet, other } = await twoWithDue(t.db, org);
    await look(t.db, org);
    await choose(t.db, { org, userId: quiet }, 'course_due', false);
    expect(new Map(await read())).toEqual(
      new Map([
        [quiet, false],
        [other, true],
      ]),
    );
  });

  it('come again once turned on, and never while the company has them off', async () => {
    const { org } = await companyWithReminders(t.db);
    const { quiet } = await twoWithDue(t.db, org);
    await choose(t.db, { org, userId: quiet }, 'course_due', false);
    await choose(t.db, { org, userId: quiet }, 'course_due', true);
    await look(t.db, org);
    expect(await queuedFor()).toContain(quiet);
    await t.db.update(dueReminderSettings).set({ enabled: false });
    expect((await read()).map(([, hasLetter]) => hasLetter)).toEqual([false, false]);
  });
});

it('emails about new courses leave out only who turned them off', async () => {
  const { org, someone: quiet } = await courseMail.companyWithEmails(t.db);
  const other = await seedPerson(t.db, org, { status: 'active' });
  await choose(t.db, { org, userId: quiet }, 'course_assigned', false);
  // The other kinds stand for themselves.
  await choose(t.db, { org, userId: other }, 'course_due', false);
  for (const userId of [quiet, other]) {
    await courseMail.give(t.db, org, userId);
  }
  await courseMail.tenMinutesLater(t.db, org);
  const read = await readAll(t.db, COURSE_ASSIGNED, (email) => readCourseLetter(t.db, email));
  expect(new Map(read)).toEqual(
    new Map([
      [quiet, false],
      [other, true],
    ]),
  );
});

describe('weekly emails about late people', () => {
  it('are not added for a manager who turned them off', async () => {
    const w = await team(t.db);
    await choose(t.db, managerOf(w), 'team_late', false);
    await w.look();
    expect(await queuedFor()).not.toContain(w.manager);
  });

  it('say nothing to a manager who turned them off while one waited', async () => {
    const w = await team(t.db);
    await w.look();
    await choose(t.db, managerOf(w), 'team_late', false);
    const read = await readAll(t.db, TEAM_LATE, (email) => readManagerLetter(t.db, email));
    expect(read).toEqual([[w.manager, false]]);
  });
});

describe('weekly emails about who finished', () => {
  it('are not added for a manager who turned them off, and the other weekly email is', async () => {
    const w = await finishedTeam(t.db);
    await w.change({ completedAt: null });
    await w.finish(w.someone, 'Fire safety');
    await w.settings({ managersSince: monday(2) });
    await choose(t.db, managerOf(w), 'team_finished', false);
    await w.look();
    const queued = await t.db.select().from(mailQueue);
    const theirs = queued.filter(({ userId }) => userId === w.manager);
    expect(theirs.map(({ kind }) => kind)).toEqual([TEAM_LATE]);
  });

  it('say nothing to a manager who turned them off while one waited', async () => {
    const w = await finishedTeam(t.db);
    await w.look();
    await choose(t.db, managerOf(w), 'team_finished', false);
    const read = await readAll(t.db, TEAM_FINISHED, (email) => readFinishedLetter(t.db, email));
    expect(read).toEqual([[w.manager, false]]);
  });
});

describe('phone alerts', () => {
  const at = new Date('2026-06-18T12:00:00Z');

  async function withMessage() {
    const { org, someone: userId } = await companyWithReminders(t.db);
    const phone = { token: `phone-${userId}`, key: 'A'.repeat(43), platform: 'ios' } as const;
    await registerDevice(t.db, { organisationId: org, id: userId }, { ...phone, timeZone: 'UTC' });
    const message = { title: 'News', message: 'A new room', audienceName: 'Everyone' };
    const [{ id }] = await t.db
      .insert(schema.notifications)
      .values({ ...message, organisationId: org, audience: 'everyone', sentAt: at })
      .returning();
    const receipt = { organisationId: org, userId, notificationId: id, sentAt: at };
    await t.db.insert(notificationReceipts).values(receipt);
    return { org, userId };
  }

  it('stay away from who turned them off, and the message stays in the inbox', async () => {
    const [quiet, other] = [await withMessage(), await withMessage()];
    await choose(t.db, quiet, 'message', false);
    const alerts = await claimPhoneAlerts(t.db, at);
    expect(alerts.map(({ userId }) => userId)).toEqual([other.userId]);
    const receipts = await t.db.select().from(notificationReceipts);
    expect(receipts.map(({ userId }) => userId)).toContain(quiet.userId);
  });

  it('are asked about again right before one is sent', async () => {
    const person = await withMessage();
    const alerts = await claimPhoneAlerts(t.db, at);
    const mine = alerts.find(({ userId }) => userId === person.userId)!;
    expect(await currentPhoneAlert(t.db, mine, at)).toBeDefined();
    await choose(t.db, person, 'message', false);
    expect(await currentPhoneAlert(t.db, mine, at)).toBeUndefined();
  });
});
