import { eq, inArray, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedCourse, unnamed } from '../../__tests__/course-seeds.js';
import { joinGroup } from '../../__tests__/enrolment-rules.js';
import { seedGroup } from '../../__tests__/groups.js';
import { policy } from '../../__tests__/people.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import * as reminders from '../../due-reminders/__tests__/world.js';
import { type PeopleActor } from '../../people/types.js';
import { auditEvents, enrolmentRules, enrolments, roleAssignments } from '../../schema.js';
import { changeDueForMany, lookAtDueForMany, type ManyPeople } from '../due-for-many.js';
import { enrolByHand } from '../enrol-by-hand.js';
import { listCourseLearners } from '../lists.js';

const DUE = new Date('2990-06-01T23:59:59.000Z');
const LIMIT = 100;
const POLICY = policy('people');

let t: OpenTestDb;
let org: string;
let actor: PeopleActor;
let courseId: string;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  const id = await seedPerson(t.db, org, { status: 'active' });
  await t.db.insert(roleAssignments).values({ organisationId: org, userId: id, role: 'admin' });
  actor = { id, organisationId: org, requestId: 'req-1' };
  courseId = await seedCourse(t.db, org);
});

async function enrolled(changes: Partial<typeof enrolments.$inferInsert> = {}): Promise<string> {
  const userId = await seedPerson(t.db, org, { status: 'active' });
  await enrolByHand(t.db, unnamed(org), { courseId, userId });
  if (Object.keys(changes).length > 0) {
    await t.db.update(enrolments).set(changes).where(eq(enrolments.userId, userId));
  }
  return userId;
}
const look = async (who: ManyPeople, dueAt: Date | null = DUE) => {
  const result = await lookAtDueForMany(t.db, org, { courseId, dueAt, who });
  if (result.status !== 'looked') {
    throw new Error(result.status);
  }
  return result.look;
};
const save = (who: ManyPeople, seen: string, { dueAt = DUE as Date | null, limit = LIMIT } = {}) =>
  changeDueForMany(t.db, actor, POLICY, { courseId, dueAt, who, seen, limit });
const datesOf = async (people: string[]) =>
  (await t.db.select().from(enrolments).where(inArray(enrolments.userId, people))).map(
    ({ dueAt }) => dueAt,
  );
const recordsOf = (action: string) =>
  t.db
    .select()
    .from(auditEvents)
    .where(sql`${auditEvents.organisationId} = ${org} and ${auditEvents.action} = ${action}`);

const ALL = { status: 'all' } as const;

describe('one due date for many people', () => {
  it('says first who gets it and who keeps theirs, and then does just that', async () => {
    const [one, two] = [await enrolled(), await enrolled({ dueAt: new Date('2980-01-01') })];
    const kept = [
      await enrolled({ completedAt: new Date() }),
      await enrolled({ endsAt: new Date('2020-01-01') }),
      await enrolled({ byHand: false }),
      await enrolled({ dueAt: DUE }),
      await enrolled({ endsAt: new Date('2990-01-01') }),
    ];
    await enrolled({ removedAt: new Date() });
    const before = await datesOf(kept);
    const { changes, left, seen } = await look(ALL);
    expect(changes).toBe(2);
    expect(left).toEqual({
      notEnrolled: 0,
      finished: 1,
      accessEnded: 1,
      dueElsewhere: 1,
      alreadySo: 1,
      accessEndsBefore: 1,
    });
    expect(await datesOf([one])).toEqual([null]);

    expect(await save(ALL, seen)).toEqual({ status: 'saved', changed: 2, keepEarlier: 0, left });
    expect(await datesOf([one, two])).toEqual([DUE, DUE]);
    expect(await datesOf(kept)).toEqual(before);
  });

  it('keeps one record with the count and one for each person', async () => {
    const people = [await enrolled(), await enrolled()];
    await save({ people }, (await look({ people })).seen);
    expect(await recordsOf('course.due_dates_changed')).toMatchObject([
      { actorId: actor.id, targetId: courseId, details: { people: '2', due: 'fixed' } },
    ]);
    const each = await recordsOf('enrolment.due_changed');
    expect(each.map(({ targetId }) => targetId).sort()).toEqual([...people].sort());
    expect(each[0].details).toEqual({ courseId, due: 'fixed' });
  });

  it('takes the date away from the people who are named, and from nobody else', async () => {
    const [one, other] = [await enrolled({ dueAt: DUE }), await enrolled({ dueAt: DUE })];
    const gone = crypto.randomUUID();
    const { changes, left, seen } = await look({ people: [one, gone] }, null);
    expect([changes, left.notEnrolled]).toEqual([1, 1]);
    await save({ people: [one, gone] }, seen, { dueAt: null });
    expect(await datesOf([one])).toEqual([null]);
    expect(await datesOf([other])).toEqual([DUE]);
  });

  it('goes by the filter of the list', async () => {
    const late = await enrolled({ dueAt: new Date('2020-01-01') });
    const other = await enrolled();
    const { changes, seen } = await look({ status: 'late' });
    expect(changes).toBe(1);
    await save({ status: 'late' }, seen);
    expect(await datesOf([late])).toEqual([DUE]);
    expect(await datesOf([other])).toEqual([null]);
  });

  it('changes nothing when it is sent once more', async () => {
    await enrolled();
    const { seen } = await look(ALL);
    await save(ALL, seen);
    expect(await save(ALL, seen)).toMatchObject({ status: 'saved', changed: 0 });
    expect(await recordsOf('course.due_dates_changed')).toHaveLength(1);
  });
});

describe('people who also have the course from a group', () => {
  const EARLY = new Date('2985-03-01T23:59:59.000Z');
  const scope = () => ({ organisationId: org, units: 'all' as const });

  /** Enrolled by hand, and in a group whose course is due by then. */
  async function both(dueAt: Date | null) {
    const userId = await enrolled();
    const groupId = await seedGroup(t.db, org);
    await joinGroup(t.db, { organisationId: org, userId }, groupId);
    const rule = { organisationId: org, courseId, kind: 'group' as const, groupId, dueAt };
    const [{ id }] = await t.db.insert(enrolmentRules).values(rule).returning();
    return { userId, ruleId: id };
  }
  const dueOf = async (userId: string) => {
    const page = await listCourseLearners(t.db, { scope: scope(), courseId, limit: 50 });
    return page?.items.find((row) => row.userId === userId)?.dueAt;
  };

  it('are counted apart where the earlier date of the group stays', async () => {
    const [only, early] = [await enrolled(), await both(EARLY)];
    const later = await both(new Date('2995-01-01T23:59:59.000Z'));
    const none = await both(null);
    const { changes, keepEarlier, seen } = await look(ALL);
    expect([changes, keepEarlier]).toEqual([4, 1]);
    expect(await save(ALL, seen)).toMatchObject({ status: 'saved', changed: 4, keepEarlier: 1 });
    expect(await dueOf(early.userId)).toEqual(EARLY);
    for (const userId of [only, later.userId, none.userId]) {
      expect(await dueOf(userId)).toEqual(DUE);
    }
    expect(await datesOf([early.userId])).toEqual([DUE]);
  });

  it('are counted for any date of the group when their own is taken away', async () => {
    const [early, none] = [await both(EARLY), await both(null)];
    await save(ALL, (await look(ALL)).seen);
    const { changes, keepEarlier, seen } = await look(ALL, null);
    expect([changes, keepEarlier]).toEqual([2, 1]);
    await save(ALL, seen, { dueAt: null });
    expect(await dueOf(early.userId)).toEqual(EARLY);
    expect(await dueOf(none.userId)).toBeNull();
  });

  it('are counted again when the date of the group changed since the check', async () => {
    const { userId, ruleId } = await both(EARLY);
    const { seen } = await look(ALL);
    await t.db.update(enrolmentRules).set({ dueAt: null }).where(eq(enrolmentRules.id, ruleId));
    expect(await save(ALL, seen)).toEqual({ status: 'changed_since' });
    expect(await datesOf([userId])).toEqual([null]);
  });
});

describe('a change of many dates that is refused', () => {
  it('saves nothing for anybody when one person changed since the check', async () => {
    const [one, two] = [await enrolled(), await enrolled()];
    const { seen } = await look(ALL);
    const newer = new Date('2985-01-01T23:59:59.000Z');
    await t.db.update(enrolments).set({ dueAt: newer }).where(eq(enrolments.userId, one));
    expect(await save(ALL, seen)).toEqual({ status: 'changed_since' });
    expect(await datesOf([one])).toEqual([newer]);
    expect(await datesOf([two])).toEqual([null]);

    const again = await look(ALL);
    await enrolled();
    expect(await save(ALL, again.seen)).toEqual({ status: 'changed_since' });
    expect(await recordsOf('course.due_dates_changed')).toEqual([]);
  });

  it('is refused for another date than the one that was checked', async () => {
    await enrolled();
    const { seen } = await look(ALL);
    const other = new Date('2991-01-01T23:59:59.000Z');
    expect(await save(ALL, seen, { dueAt: other })).toEqual({ status: 'changed_since' });
  });

  it('is refused for a day that is over, for too many people, and without the right', async () => {
    const people = [await enrolled(), await enrolled()];
    const past = { courseId, dueAt: new Date('2020-01-01'), who: ALL };
    expect(await lookAtDueForMany(t.db, org, past)).toEqual({ status: 'due_passed' });
    const { seen } = await look(ALL);
    expect(await save(ALL, seen, { dueAt: past.dueAt })).toEqual({ status: 'due_passed' });
    expect(await save(ALL, seen, { limit: 1 })).toEqual({ status: 'too_many' });
    await t.db.delete(roleAssignments).where(eq(roleAssignments.userId, actor.id));
    expect(await save(ALL, seen)).toEqual({ status: 'not_allowed' });
    expect(await datesOf(people)).toEqual([null, null]);
  });

  it('never reaches the people of another company', async () => {
    const one = await enrolled();
    const elsewhere = await seedOrganisation(t.db);
    const asked = { courseId, dueAt: DUE, who: { people: [one] } };
    expect(await lookAtDueForMany(t.db, elsewhere, asked)).toMatchObject({
      look: { changes: 0, left: { notEnrolled: 1 } },
    });
  });
});

describe('the reminders after a change of many dates', () => {
  it('follow the new date, with no more than one mail a day for each person', async () => {
    await reminders.remindersOn(t.db, org);
    const people = [await enrolled(), await enrolled()];
    for (const inDays of [7, 1, 7]) {
      const dueAt = reminders.endOfDay(inDays);
      const { seen } = await look({ people }, dueAt);
      await save({ people }, seen, { dueAt });
      await reminders.look(t.db, org);
    }
    const sent = new Map<string, number>();
    for (let email = await reminders.next(t.db); email; email = await reminders.next(t.db)) {
      sent.set(email.userId ?? '', (sent.get(email.userId ?? '') ?? 0) + 1);
    }
    for (const person of people) {
      expect(sent.get(person)).toBe(1);
    }
  });
});
