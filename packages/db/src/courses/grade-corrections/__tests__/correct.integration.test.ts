import { randomUUID } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { finishedAt } from '../../../__tests__/course-item-seeds.js';
import { judgeByAverage } from '../../../__tests__/pass-grade-seeds.js';
import {
  awardsOf,
  expiresIn,
  giveCertificates,
  renew,
  renewalsOf,
} from '../../../__tests__/renewal-seeds.js';
import {
  openTestDb,
  seedOrganisation,
  seedUnit,
  type OpenTestDb,
} from '../../../__tests__/test-db.js';
import { auditEvents, courses } from '../../../schema.js';
import { wholeOrganisation } from '../../../unit-scope.js';
import { removeEnrolment } from '../../enrolments.js';
import { listKeptResults } from '../../scores.js';
import { BETTER, seedCorrectable } from './correction-seeds.js';

let t: OpenTestDb;
let org: string;

beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
});
afterAll(() => t.close());
beforeEach(judgeByAverage);

type Seeded = Awaited<ReturnType<typeof seedCorrectable>>;
const isFinished = async ({ id }: Seeded) => (await finishedAt(t.db, id)) !== null;
const counted = async ({ id }: Seeded) =>
  (await listKeptResults(t.db, org, [id])).map(({ corrected, handIn }) => [
    corrected,
    handIn?.score ?? null,
  ]);

describe('a correction', () => {
  it.each([
    ['without a score', null],
    ['with a score below the pass grade', 40],
  ])('completes the course of work that was accepted %s', async (_what, score) => {
    const a = await seedCorrectable(t.db, org);
    await a.accepted({ score });
    expect(await isFinished(a)).toBe(false);
    const low = await a.correct({ score: 69 });
    expect(low).toMatchObject({ status: 'saved', events: [] });
    expect(await isFinished(a)).toBe(false);
    const high = await a.correct({ score: 70, seen: 1 });
    expect(high).toMatchObject({
      status: 'saved',
      changed: true,
      events: [{ type: 'course_completed', userId: a.userId, courseId: a.courseId }],
    });
    expect(await isFinished(a)).toBe(true);
  });

  it('is kept with who, why and every one before, beside what the lesson reported', async () => {
    const a = await seedCorrectable(t.db, org);
    await a.accepted({ score: 40 });
    await a.correct();
    await a.correct({ score: 60, reason: 'A slip', seen: 1 }, { by: a.other });
    expect((await a.read())?.corrections).toMatchObject([
      { number: 2, score: 60, reason: 'A slip', byName: null },
      { number: 1, score: 85, reason: BETTER.reason, byName: 'Mira Stone' },
    ]);
    expect(await counted(a)).toEqual([[60, 40]]);
    const { action, targetId } = auditEvents;
    const isThis = and(eq(action, 'enrolment.grade_corrected'), eq(targetId, a.userId));
    const said = await t.db.select().from(auditEvents).where(isThis);
    expect(said.map(({ details }) => details)).toEqual([
      { courseId: a.courseId },
      { courseId: a.courseId },
    ]);
  });

  it('is taken back with a reason, and no completion goes with it', async () => {
    const a = await seedCorrectable(t.db, org);
    await a.accepted({ score: 40 });
    await a.correct();
    const back = await a.correct({ score: null, reason: 'The wrong person', seen: 1 });
    expect(back).toMatchObject({ status: 'saved', lesson: { corrections: [{ score: null }, {}] } });
    expect(await counted(a)).toEqual([[null, 40]]);
    expect(await isFinished(a)).toBe(true);
  });

  it('sent twice is saved once, and with an older view not at all', async () => {
    const a = await seedCorrectable(t.db, org);
    await a.accepted();
    await a.correct();
    expect(await a.correct()).toMatchObject({ status: 'saved', changed: false });
    expect(await a.correct({}, { by: a.other })).toEqual({ status: 'changed_meanwhile' });
    expect(await a.correct({ score: 50 })).toEqual({ status: 'changed_meanwhile' });
    expect((await a.read())?.corrections).toHaveLength(1);
  });

  it('waits for work that can still be handed in or reviewed', async () => {
    const a = await seedCorrectable(t.db, org);
    expect(await a.correct()).toEqual({ status: 'not_accepted' });
    const work = await a.handedIn();
    expect(await a.correct()).toEqual({ status: 'not_accepted' });
    await a.review(work, { decision: 'revise', comment: 'Add an ending.', score: 40 });
    expect(await a.correct()).toEqual({ status: 'not_accepted' });
  });

  it('completes nothing in a draft', async () => {
    const a = await seedCorrectable(t.db, org);
    await a.accepted();
    await t.db.update(courses).set({ published: false }).where(eq(courses.id, a.courseId));
    expect(await a.correct()).toMatchObject({ status: 'saved', events: [] });
    expect(await isFinished(a)).toBe(false);
  });
});

describe('nobody corrects', () => {
  it('their own score', async () => {
    const a = await seedCorrectable(t.db, org);
    await a.accepted();
    expect(await a.correct({}, { by: a.userId })).toEqual({ status: 'own' });
  });

  it('someone outside their teams or their company, or who was taken out', async () => {
    const a = await seedCorrectable(t.db, org);
    await a.accepted();
    const unit = await seedUnit(t.db, org);
    const scopes = [
      { organisationId: org, units: [unit] },
      wholeOrganisation(await seedOrganisation(t.db)),
    ];
    for (const scope of scopes) {
      expect(await a.correct({}, { scope })).toEqual({ status: 'not_found' });
      expect(await a.read({ scope })).toBeUndefined();
    }
    await removeEnrolment(t.db, { organisationId: org, courseId: a.courseId, userId: a.userId });
    expect(await a.correct()).toEqual({ status: 'not_found' });
  });

  it('a lesson that is not in the course', async () => {
    const a = await seedCorrectable(t.db, org);
    expect(await a.correct({}, { lessonId: randomUUID() })).toEqual({ status: 'not_found' });
    expect(await a.correct({}, { lessonId: a.courseId })).toEqual({ status: 'not_found' });
  });
});

describe('a correction from before a renewal', () => {
  it('stays with its round, and a new one finishes the renewal', async () => {
    const a = await seedCorrectable(t.db, org);
    await giveCertificates(t.db, a);
    await a.accepted({ score: 40 });
    await a.correct();
    await expiresIn(t.db, a, 20);
    expect(await renew(t.db, a)).toMatchObject({ status: 'started' });
    expect(await a.read()).toMatchObject({ notYet: 'not_started', corrections: [{ score: 85 }] });
    expect(await a.correct({ seen: 1 })).toEqual({ status: 'not_started' });

    const attemptId = await a.attemptOf(a.items[0]);
    const id = randomUUID();
    await a.handIn('Again', id, { attemptId });
    await a.review(id);
    expect(await renewalsOf(t.db, a)).toMatchObject([{ finishedAt: null }]);
    expect(await a.correct({ score: 75 })).toMatchObject({ status: 'saved' });
    expect(await renewalsOf(t.db, a)).toMatchObject([{ finishedAt: expect.any(Date) }]);
    expect(await awardsOf(t.db, a)).toHaveLength(2);
  });
});
