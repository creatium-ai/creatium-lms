import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedEnrolment, stored, type SeededEnrolment } from '../../__tests__/course-seeds.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { type AuditActor } from '../../audit.js';
import { auditEvents } from '../../schema.js';
import { markComplete, takeBackMark, type Mark } from '../completion-mark.js';
import { launchCourse } from '../launch.js';
import { confirmCompletion } from '../progress.js';

const MINE = { day: '2026-12-01', reason: 'Attended the class on site' };
const THEIRS = { day: '2026-12-03', reason: 'Signed the attendance list' };

let t: OpenTestDb;
let actor: AuditActor;
let who: SeededEnrolment;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  const org = await seedOrganisation(t.db);
  actor = { id: await seedPerson(t.db, org), organisationId: org, requestId: null };
  who = await seedEnrolment(t.db, org);
});

const mark = (given: Mark, was?: Mark | null) =>
  markComplete(t.db, actor, { ...who, ...given, was });
const undo = (was?: Mark) => takeBackMark(t.db, actor, { ...who, was });
const records = async () =>
  (await t.db.select().from(auditEvents).where(eq(auditEvents.targetId, who.userId))).length;

/** The mark that stands, or null. */
async function standing(): Promise<Mark | null> {
  const { completedDay: day, completedReason: reason } = await stored.enrolment(t.db, who.id);
  return day === null || reason === null ? null : { day, reason };
}

async function finishThemselves() {
  const launched = await launchCourse(t.db, who);
  const attemptId = 'attempt' in launched ? launched.attempt.id : '';
  await confirmCompletion(t.db, { ...who, attemptId });
}

describe('marking a course by somebody who saw no mark', () => {
  it('is refused once a colleague marked it, and changes nothing', async () => {
    await mark(THEIRS);
    expect(await mark(MINE, null)).toEqual({ status: 'mark_changed' });
    expect(await standing()).toEqual(THEIRS);
    expect(await records()).toBe(1);
  });

  it('goes over that mark once it was seen', async () => {
    await mark(THEIRS);
    expect(await mark(MINE, THEIRS)).toMatchObject({ status: 'marked', changed: true });
    expect(await standing()).toEqual(MINE);
  });

  it('is written where nobody marked it meanwhile', async () => {
    expect(await mark(MINE, null)).toMatchObject({ status: 'marked', changed: true });
  });

  it('is not refused when it is sent again after a lost answer', async () => {
    await mark(MINE, null);
    expect(await mark(MINE, null)).toMatchObject({ status: 'marked', changed: false });
    expect(await records()).toBe(1);
  });

  it('says that the person completed it, where they did so meanwhile', async () => {
    await finishThemselves();
    expect(await mark(MINE, null)).toEqual({ status: 'completed' });
  });
});

describe('marking a course by somebody who saw a mark', () => {
  it.each([
    ['another reason', { ...THEIRS, reason: 'Class on site' }],
    ['another day', { ...THEIRS, day: '2026-12-04' }],
  ])('is refused when it has %s now', async (_what, now) => {
    await mark(now);
    expect(await mark(MINE, THEIRS)).toEqual({ status: 'mark_changed' });
    expect(await standing()).toEqual(now);
  });

  it('is refused when it was undone', async () => {
    expect(await mark(MINE, THEIRS)).toEqual({ status: 'mark_changed' });
    expect(await standing()).toBeNull();
    expect(await records()).toBe(0);
  });
});

describe('undoing a mark that was seen', () => {
  it('is refused when it was marked anew, and leaves the new mark', async () => {
    await mark(THEIRS);
    expect(await undo(MINE)).toEqual({ status: 'mark_changed' });
    expect(await standing()).toEqual(THEIRS);
    expect(await records()).toBe(1);
  });

  it('is done where it still stands', async () => {
    await mark(MINE);
    expect(await undo(MINE)).toMatchObject({ status: 'taken_back', changed: true });
    expect(await standing()).toBeNull();
  });

  it('is not refused when it is gone already, and keeps no second record', async () => {
    await mark(MINE);
    await undo(MINE);
    const again = await undo(MINE);
    expect(again).toMatchObject({ status: 'taken_back', changed: false });
    expect(again).toMatchObject({ enrolment: { id: who.id, completedAt: null } });
    expect(await records()).toBe(2);
  });

  it('gives the person’s own date back, also when it is sent again', async () => {
    await mark(MINE);
    await finishThemselves();
    const first = await undo(MINE);
    expect(first).toMatchObject({ enrolment: { completedAt: expect.any(Date) } });
    expect(await undo(MINE)).toEqual({ ...first, changed: false });
  });
});

describe('without the mark that was seen', () => {
  it('goes over whatever stands, and there has to be one to undo', async () => {
    await mark(THEIRS);
    expect(await mark(MINE)).toMatchObject({ status: 'marked', changed: true });
    expect(await undo()).toMatchObject({ status: 'taken_back', changed: true });
    expect(await undo()).toEqual({ status: 'not_marked' });
  });

  it('keeps a record of each', async () => {
    await mark(MINE);
    await undo();
    const removed = and(
      eq(auditEvents.targetId, who.userId),
      eq(auditEvents.action, 'enrolment.mark_removed'),
    );
    expect(await t.db.select().from(auditEvents).where(removed)).toHaveLength(1);
  });
});
