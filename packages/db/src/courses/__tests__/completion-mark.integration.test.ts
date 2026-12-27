import { asc, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { hideItem, saveItems, seedInModules } from '../../__tests__/course-item-seeds.js';
import {
  seedCourse,
  seedEnrolment,
  stored,
  type SeededEnrolment,
} from '../../__tests__/course-seeds.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  SQLSTATE,
  sqlStateOf,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { type AuditActor } from '../../audit.js';
import { auditEvents, enrolments, users } from '../../schema.js';
import { markComplete, takeBackMark } from '../completion-mark.js';
import { enrolByHand, removeByHand } from '../enrol-by-hand.js';
import { launchItem } from '../items/launch.js';
import { launchCourse } from '../launch.js';
import { confirmCompletion } from '../progress.js';

const DAY = '2026-12-01';
const REASON = 'Attended the class on site';
const MARK = { day: DAY, reason: REASON };
const AT_DAY = new Date('2026-12-01T10:00:00.000Z');
const KEPT = { completedAt: AT_DAY, completedDay: DAY };
const HOUR = 3_600_000;

let t: OpenTestDb;
let org: string;
let actor: AuditActor;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  actor = { id: await seedPerson(t.db, org), organisationId: org, requestId: 'req-1' };
});

const mark = (who: SeededEnrolment, given: Partial<typeof MARK> = {}) =>
  markComplete(t.db, actor, { ...who, ...MARK, ...given });
const takeBack = (who: SeededEnrolment) => takeBackMark(t.db, actor, who);
const rowOf = ({ id }: SeededEnrolment) => stored.enrolment(t.db, id);

const records = async () =>
  (
    await t.db
      .select()
      .from(auditEvents)
      .where(eq(auditEvents.organisationId, org))
      .orderBy(asc(auditEvents.createdAt))
  ).map(({ action, actorId, targetType, targetId, details }) => ({
    action,
    by: actorId,
    type: targetType,
    who: targetId,
    details,
  }));

async function open(who: SeededEnrolment, itemId?: string): Promise<string> {
  const result = itemId
    ? await launchItem(t.db, { ...who, itemId })
    : await launchCourse(t.db, who);
  if (result.status !== 'launched') {
    throw new Error(`the launch was refused: ${result.status}`);
  }
  return result.attempt.id;
}

const finish = async (who: SeededEnrolment, itemId?: string) => {
  const attemptId = await open(who, itemId);
  expect(await confirmCompletion(t.db, { ...who, attemptId })).toMatchObject({ status: 'ok' });
  return stored.attempt(t.db, attemptId);
};

describe('marking somebody as completed', () => {
  it('keeps the day, the reason and who did it, and writes no attempt', async () => {
    const who = await seedEnrolment(t.db, org);
    expect(await mark(who)).toMatchObject({ status: 'marked', changed: true });
    expect(await rowOf(who)).toMatchObject({
      completedAt: AT_DAY,
      completedReason: REASON,
      completedDay: DAY,
      completedBy: actor.id,
    });
    expect(await stored.attemptsOf(t.db, who.id)).toEqual([]);
  });

  it('is never later than now when the day is today', async () => {
    const who = await seedEnrolment(t.db, org);
    await mark(who, { day: new Date().toISOString().slice(0, 10) });
    const { completedAt } = await rowOf(who);
    expect(completedAt?.getTime()).toBeLessThanOrEqual(Date.now());
  });

  it('takes today where the day has already begun, and no later day', async () => {
    const who = await seedEnrolment(t.db, org);
    const dayIn = (hours: number) => new Date(Date.now() + hours * HOUR).toISOString().slice(0, 10);
    expect(await mark(who, { day: dayIn(14 + 24) })).toEqual({ status: 'day_to_come' });
    expect(await rowOf(who)).toMatchObject({ completedAt: null, completedReason: null });
    expect(await mark(who, { day: dayIn(13.9) })).toMatchObject({ status: 'marked' });
  });

  it('puts another day and reason in place of the first, and keeps a record of each', async () => {
    const who = await seedEnrolment(t.db, org);
    await mark(who);
    expect(await mark(who)).toMatchObject({ status: 'marked', changed: false });
    const second = { ...actor, id: await seedPerson(t.db, org) };
    const other = { day: '2026-11-20', reason: 'Signed the attendance list' };
    expect(await markComplete(t.db, second, { ...who, ...other })).toMatchObject({ changed: true });
    expect(await rowOf(who)).toMatchObject({
      completedAt: new Date('2026-11-20T10:00:00.000Z'),
      completedReason: other.reason,
      completedBy: second.id,
    });
    const { courseId, userId } = who;
    const about = { action: 'enrolment.marked_complete', type: 'person', who: userId };
    expect(await records()).toEqual([
      { ...about, by: actor.id, details: { courseId, ...MARK } },
      { ...about, by: second.id, details: { courseId, ...other } },
    ]);
  });

  it('never touches a completion of their own', async () => {
    const who = await seedEnrolment(t.db, org);
    const { completedAt } = await finish(who);
    expect(await mark(who)).toEqual({ status: 'completed' });
    expect(await rowOf(who)).toMatchObject({ completedAt, completedReason: null });
    expect(await records()).toEqual([]);
  });

  it('is for somebody enrolled now, in the same organisation', async () => {
    const who = await seedEnrolment(t.db, org);
    const stranger = await seedEnrolment(t.db, await seedOrganisation(t.db));
    await removeByHand(t.db, actor, who);
    const nobody = { ...who, userId: await seedPerson(t.db, org) };
    for (const each of [who, stranger, nobody]) {
      expect(await mark(each)).toEqual({ status: 'not_enrolled' });
      expect(await takeBack(each)).toEqual({ status: 'not_enrolled' });
    }
    expect(await rowOf(stranger)).toMatchObject({ completedAt: null });
  });

  it('is written with its record or not at all', async () => {
    const who = await seedEnrolment(t.db, org);
    const broken = { ...actor, requestId: 'x'.repeat(10_000), id: 'not-an-id' };
    await expect(markComplete(t.db, broken, { ...who, ...MARK })).rejects.toThrow();
    expect(await rowOf(who)).toMatchObject({ completedAt: null });
    await mark(who);
    await expect(takeBackMark(t.db, broken, who)).rejects.toThrow();
    expect(await rowOf(who)).toMatchObject({ completedReason: REASON });
  });
});

describe('what the person does after a mark', () => {
  it('leaves the mark and its day, and says nothing of a course completed', async () => {
    const who = await seedEnrolment(t.db, org);
    await mark(who);
    const attemptId = await open(who);
    const done = await confirmCompletion(t.db, { ...who, attemptId });
    expect(done).toMatchObject({ status: 'ok', attempt: { progress: 1 } });
    expect(done).not.toHaveProperty('attempt.events');
    expect(await rowOf(who)).toMatchObject({ completedAt: AT_DAY, completedReason: REASON });
  });

  it('is found again when the mark is taken back', async () => {
    const who = await seedEnrolment(t.db, org);
    await mark(who);
    const { completedAt } = await finish(who);
    expect(await takeBack(who)).toMatchObject({ status: 'taken_back', enrolment: { completedAt } });
    expect(await rowOf(who)).toMatchObject({
      completedAt,
      completedReason: null,
      completedBy: null,
    });
    expect(await takeBack(who)).toEqual({ status: 'not_marked' });
  });

  it('is added up from the lessons while the mark stands', async () => {
    const who = await seedInModules(t.db, org, [{}, {}]);
    await mark(who);
    await finish(who, who.items[0]);
    expect(await takeBack(who)).toMatchObject({ enrolment: { completedAt: null } });

    await mark(who);
    await saveItems(t.db, who, (tx) => hideItem(tx, who.items[1]));
    expect(await rowOf(who)).toMatchObject({ completedAt: AT_DAY });
    const own = (await stored.attemptsOf(t.db, who.id)).find(({ itemId }) => itemId === null);
    expect(own).toMatchObject({ progress: 1, completedAt: expect.any(Date) });
    expect(await takeBack(who)).toMatchObject({ enrolment: { completedAt: own?.completedAt } });
  });
});

describe('taking a mark back', () => {
  it('leaves somebody who did nothing as not completed, and keeps a record', async () => {
    const who = await seedEnrolment(t.db, org);
    await mark(who);
    expect(await takeBack(who)).toMatchObject({ enrolment: { completedAt: null } });
    const [, last] = await records();
    expect(last).toEqual({
      action: 'enrolment.mark_removed',
      by: actor.id,
      type: 'person',
      who: who.userId,
      details: { courseId: who.courseId },
    });
  });

  it('is refused for a completion of their own', async () => {
    const who = await seedEnrolment(t.db, org);
    const { completedAt } = await finish(who);
    expect(await takeBack(who)).toEqual({ status: 'not_marked' });
    expect(await rowOf(who)).toMatchObject({ completedAt });
    expect(await records()).toEqual([]);
  });
});

describe('a mark on its enrolment', () => {
  it('stays when the person is removed and enrolled again, as a completion does', async () => {
    const who = await seedEnrolment(t.db, org);
    await mark(who);
    await removeByHand(t.db, actor, who);
    expect(await rowOf(who)).toMatchObject({ completedAt: AT_DAY, completedReason: REASON });
    const again = await enrolByHand(t.db, actor, who);
    const kept = {
      completedAt: AT_DAY,
      completedReason: REASON,
      completedDay: DAY,
      completedBy: actor.id,
    };
    expect(again).toMatchObject({ enrolment: { removedAt: null, ...kept } });
    expect(await rowOf(who)).toMatchObject(kept);
  });

  it('stays when the person who made it is deleted', async () => {
    const who = await seedEnrolment(t.db, org);
    await mark(who);
    await t.db.delete(users).where(eq(users.id, actor.id as string));
    expect(await rowOf(who)).toMatchObject({ completedReason: REASON, completedBy: null });
    expect(await takeBackMark(t.db, { ...actor, id: null }, who)).toMatchObject({
      status: 'taken_back',
    });
  });

  it.each([
    ['a mark without a completion', { completedReason: REASON, completedDay: DAY }],
    ['a reason without a day', { completedReason: REASON, completedAt: AT_DAY }],
    ['a day without a reason', { completedDay: DAY, completedAt: AT_DAY }],
    ['an empty reason', { ...KEPT, completedReason: '' }],
    ['a reason that is too long', { ...KEPT, completedReason: 'a'.repeat(201) }],
  ])('cannot be %s', async (_what, values) => {
    const userId = await seedPerson(t.db, org);
    const courseId = await seedCourse(t.db, org);
    const row = { organisationId: org, userId, courseId, ...values };
    expect(await sqlStateOf(t.db.insert(enrolments).values(row))).toBe(SQLSTATE.check);
  });

  it('cannot name somebody without a reason', async () => {
    const who = await seedEnrolment(t.db, org);
    const write = t.db
      .update(enrolments)
      .set({ completedBy: actor.id })
      .where(eq(enrolments.id, who.id));
    expect(await sqlStateOf(write)).toBe(SQLSTATE.check);
  });
});
