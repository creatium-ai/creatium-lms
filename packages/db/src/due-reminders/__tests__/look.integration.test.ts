import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedCourse, unnamed } from '../../__tests__/course-seeds.js';
import { joinGroup } from '../../__tests__/enrolment-rules.js';
import { seedGroup } from '../../__tests__/groups.js';
import { seedAssignment, seedPath } from '../../__tests__/learning-paths.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { enrolByHand } from '../../courses/enrol-by-hand.js';
import { emailSent } from '../../mail-queue/index.js';
import * as schema from '../../schema.js';
import { companiesToRemind } from '../look.js';
import * as w from './world.js';

const { courses, dueReminderSettings, enrolmentRuleCoverage, enrolmentRules } = schema;
const { enrolments, mailQueue, organisations, users } = schema;

let t: OpenTestDb;
let org: string;
let someone: string;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  await t.db.delete(mailQueue);
  await t.db.delete(dueReminderSettings);
  ({ org, someone } = await w.companyWithReminders(t.db));
});

const give = (inDays: number, userId = someone) => w.giveDue(t.db, { org, userId }, inDays);
const look = () => w.look(t.db, org);

describe('the day of a reminder', () => {
  it.each([
    [7, [-7]],
    [1, [-1]],
    [-1, [1]],
    [-7, [7]],
    [8, []],
    [6, []],
    [0, []],
    [-2, []],
    [-8, []],
  ])('due in %i days', async (inDays, reminders) => {
    const course = await give(inDays);
    expect(await look()).toEqual(reminders.map((which) => [course, which]));
  });

  it('is added once, however often it is looked', async () => {
    const course = await give(7);
    expect(await look()).toEqual([[course, -7]]);
    expect(await look()).toEqual([]);
    expect(await look()).toEqual([]);
  });

  it('is each person’s own for days counted from when they joined', async () => {
    const group = await seedGroup(t.db, org);
    const course = await seedCourse(t.db, org);
    const rule = { organisationId: org, courseId: course, kind: 'group', groupId: group } as const;
    await t.db.insert(enrolmentRules).values({ ...rule, dueDays: 14 });
    const other = await seedPerson(t.db, org, { status: 'active' });
    for (const [userId, daysAgo] of [
      [someone, 7],
      [other, 3],
    ] as const) {
      await joinGroup(t.db, { organisationId: org, userId }, group);
      await t.db
        .update(enrolmentRuleCoverage)
        .set({ since: sql`now() - make_interval(days => ${daysAgo})` })
        .where(eq(enrolmentRuleCoverage.userId, userId));
    }
    expect(await look()).toEqual([[course, -7]]);
    expect(await t.db.select().from(mailQueue)).toMatchObject([{ userId: someone }]);
    // Four days later it is the other one's day.
    await t.db.update(enrolmentRuleCoverage).set({ since: sql`since - interval '4 days'` });
    await look();
    const reminded = await t.db.select().from(mailQueue).where(eq(mailQueue.userId, other));
    expect(reminded).toHaveLength(1);
  });

  it('is counted again from a changed due date', async () => {
    const course = await give(7);
    await look();
    await w.moveDue(t.db, someone, course, 9);
    expect(await look()).toEqual([]);
    await w.moveDue(t.db, someone, course, 1);
    expect(await look()).toEqual([[course, -1]]);
  });
});

describe('who gets none', () => {
  const past = new Date(Date.now() - 1000);
  const gone = { status: 'deactivated', deactivatedAt: past } as const;
  const reasons: [string, () => Promise<unknown>][] = [
    ['completed the course', () => t.db.update(enrolments).set({ completedAt: past })],
    ['lost the course', () => t.db.update(enrolments).set({ removedAt: past })],
    ['has no access any more', () => t.db.update(enrolments).set({ endsAt: past })],
    ['has a course without a due date', () => t.db.update(enrolments).set({ dueAt: null })],
    ['has a course that is not published', () => t.db.update(courses).set({ published: false })],
    ['is deactivated', () => t.db.update(users).set(gone).where(eq(users.id, someone))],
    ['is in a closed company', () => t.db.update(organisations).set({ closedAt: past })],
    ['is in a company without', () => t.db.update(dueReminderSettings).set({ enabled: false })],
  ];
  it.each(reasons)('somebody who %s', async (_why, change) => {
    await give(7);
    await change();
    expect(await look()).toEqual([]);
  });

  it('somebody whose learning path has a due date, and not the course', async () => {
    const path = await seedPath(t.db, org, [await seedCourse(t.db, org)]);
    const dueAt = w.endOfDay(7);
    await seedAssignment(t.db, org, path, { kind: 'person', userId: someone }, { dueAt });
    expect(await t.db.$count(enrolments, eq(enrolments.userId, someone))).toBe(1);
    expect(await look()).toEqual([]);
  });

  it('somebody of another company', async () => {
    const other = await seedOrganisation(t.db);
    const person = await seedPerson(t.db, other, { status: 'active' });
    await w.giveDue(t.db, { org: other, userId: person }, 7);
    expect(await look()).toEqual([]);
  });
});

describe('days without a look', () => {
  it('leave only the newest reminder of each course', async () => {
    const courses = [await give(-2), await give(4), await give(-7)];
    await w.goBy(t.db, org, { days: 9 });
    const added = await w.lookNow(t.db, org);
    expect(added.sort()).toEqual(
      [
        [courses[0], 1],
        [courses[1], -7],
        [courses[2], 7],
      ].sort(),
    );
  });

  it('do not bring back what is older than a week', async () => {
    const [week, older] = [await give(-14), await give(-15)];
    await w.goBy(t.db, org, { days: 30 });
    expect(await w.lookNow(t.db, org)).toEqual([[week, 7]]);
    expect(older).toBeTruthy();
  });

  it('do not keep back a newer reminder than the one that waited then', async () => {
    const course = await give(3);
    const which = { organisationId: org, userId: someone, kind: 'course_due', key: 'older' };
    const ended = { state: 'unsure', failure: 'RESTORED', endedAt: new Date() } as const;
    await t.db.insert(mailQueue).values({ ...which, ...ended });
    await w.goBy(t.db, org, { days: 5 });
    expect(await w.lookNow(t.db, org)).toEqual([[course, -7]]);
  });

  it('are not those before it was turned on', async () => {
    await give(-2);
    await give(4);
    expect(await look()).toEqual([]);
  });
});

describe('one email a day', () => {
  const sendAll = async () => {
    for (let email = await w.next(t.db); email; email = await w.next(t.db)) {
      await emailSent(t.db, email);
    }
  };

  it('leaves a course given later that day for tomorrow', async () => {
    await give(7);
    await look();
    await sendAll();
    const later = await give(7);
    expect(await look()).toEqual([]);
    // The next day.
    await t.db.update(mailQueue).set({ endedAt: sql`now() - interval '1 day'` });
    await w.moveDue(t.db, someone, later, 6);
    await w.goBy(t.db, org, { days: 1 });
    expect(await w.lookNow(t.db, org)).toEqual([[later, -7]]);
  });
});

describe('the look every hour', () => {
  it('is for the companies nobody looked at for an hour', async () => {
    expect(await companiesToRemind(t.db)).toEqual([org]);
    await w.lookNow(t.db, org);
    expect(await companiesToRemind(t.db)).toEqual([]);
    await give(7);
    expect(await w.lookNow(t.db, org)).toEqual([]);
    await w.goBy(t.db, org);
    expect(await companiesToRemind(t.db)).toEqual([org]);
  });

  it('gives a due date by hand that is in the past no reminder', async () => {
    const courseId = await seedCourse(t.db, org);
    await enrolByHand(t.db, unnamed(org), { courseId, userId: someone, dueAt: w.endOfDay(-3) });
    expect(await look()).toEqual([]);
  });
});
