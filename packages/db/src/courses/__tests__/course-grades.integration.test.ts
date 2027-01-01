import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  hideItem,
  seedInModules,
  setHidden,
  setModuleHidden,
  type InModules,
} from '../../__tests__/course-item-seeds.js';
import { SCORM_ITEM, VIDEO_ITEM } from '../../__tests__/module-seeds.js';
import { expiresIn, giveCertificates, renew } from '../../__tests__/renewal-seeds.js';
import { commitCounting, launchScorm, seedScormPackage } from '../../__tests__/scorm-seeds.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { auditEvents, courseItems, courses, enrolments, scormAttempts } from '../../schema.js';
import { readCourseGrading, saveCourseGrading, type GradePolicy } from '../course-grades.js';

const OFF: GradePolicy = { enabled: false };
let t: OpenTestDb;
let who: InModules;
let actor: { organisationId: string; id: string; requestId: null };

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  const organisationId = await seedOrganisation(t.db);
  who = await seedInModules(t.db, organisationId, [
    { ...SCORM_ITEM, title: 'First' },
    { ...VIDEO_ITEM, title: 'Watch' },
    { ...SCORM_ITEM, title: 'Second' },
  ]);
  actor = { organisationId, id: await seedPerson(t.db, organisationId), requestId: null };
});

const read = () => readCourseGrading(t.db, who);
const weights = (first: number, second: number): GradePolicy => ({
  enabled: true,
  weights: [
    { itemId: who.items[0], weight: first },
    { itemId: who.items[2], weight: second },
  ],
});
const save = (settings: GradePolicy, was: GradePolicy, by = actor) =>
  saveCourseGrading(t.db, by, { courseId: who.courseId, settings, was });
const events = () =>
  t.db.select().from(auditEvents).where(eq(auditEvents.organisationId, who.organisationId));

async function score(itemId: string) {
  await seedScormPackage(t.db, who.organisationId, who.courseId, { target: { itemId } });
  const { tokenHash } = await launchScorm(t.db, who, { itemId });
  await commitCounting(t.db, tokenHash, {}, { success: 'passed', scoreRaw: 90, scoreScaled: 0.9 });
}

describe('the grade settings of a course', () => {
  it('start off, with only the lessons that can bring a score, all equal', async () => {
    expect(await read()).toMatchObject({
      enabled: false,
      hasScores: false,
      lessons: [
        { id: who.items[0], title: 'First', weight: 1 },
        { id: who.items[2], title: 'Second', weight: 1 },
      ],
    });
  });

  it('leave out an optional lesson, so that a grade can be complete without it', async () => {
    await score(who.items[2]);
    expect((await read())?.hasScores).toBe(true);
    const isSecond = eq(courseItems.id, who.items[2]);
    await t.db.update(courseItems).set({ optional: true }).where(isSecond);
    expect(await read()).toMatchObject({
      hasScores: false,
      lessons: [{ id: who.items[0], title: 'First', weight: 1 }],
    });
  });

  it('leave out a hidden lesson, and all of a hidden module, which no learner can open', async () => {
    await score(who.items[2]);
    await setHidden(t.db, who.items[2]);
    expect(await read()).toMatchObject({
      hasScores: false,
      lessons: [{ id: who.items[0], title: 'First', weight: 1 }],
    });
    expect(await save(weights(1, 2), OFF)).toBe('changed_meanwhile');
    await setHidden(t.db, who.items[2], false);
    expect(await read()).toMatchObject({ hasScores: true, lessons: [{}, {}] });
    await setModuleHidden(t.db, who.module.id);
    expect(await read()).toMatchObject({ hasScores: false, lessons: [] });
  });

  it('keep the weights while grades are off, and record each change once', async () => {
    await save(weights(3, 0), OFF);
    await save(weights(3, 0), OFF);
    await save(OFF, weights(3, 0));
    expect((await read())?.lessons.map(({ weight }) => weight)).toEqual([3, 0]);
    expect(await events()).toMatchObject([
      { action: 'course.updated', actorId: actor.id, details: { changed: ['grades'] } },
      { action: 'course.updated', actorId: actor.id, details: { changed: ['grades'] } },
    ]);
  });

  it('refuse the second of two people who edit at once', async () => {
    await save(weights(1, 1), OFF);
    await save(weights(2, 1), weights(1, 1));
    expect(await save(weights(5, 1), weights(1, 1))).toBe('changed_meanwhile');
    expect((await read())?.lessons.map(({ weight }) => weight)).toEqual([2, 1]);
  });

  it('refuse a change that names a lesson taken out since', async () => {
    await hideItem(t.db, who.items[2]);
    expect(await save(weights(1, 2), OFF)).toBe('changed_meanwhile');
    expect(await read()).toMatchObject({ enabled: false, lessons: [{ title: 'First' }] });
  });

  it('say that people have scores, and change none of them', async () => {
    await score(who.items[0]);
    expect((await read())?.hasScores).toBe(true);
    const kept = () => t.db.select().from(scormAttempts);
    const before = await kept();
    await save(weights(0, 7), OFF);
    expect(await kept()).toEqual(before);
  });

  it('do not count the scores of a lesson that was taken out', async () => {
    await score(who.items[0]);
    await hideItem(t.db, who.items[0]);
    expect((await read())?.hasScores).toBe(false);
  });

  it('count a score from before a renewal, for as long as its lesson counts', async () => {
    await score(who.items[0]);
    await giveCertificates(t.db, who);
    await t.db.update(enrolments).set({ completedAt: new Date() }).where(eq(enrolments.id, who.id));
    await expiresIn(t.db, who, 5);
    expect(await renew(t.db, who)).toMatchObject({ status: 'started' });
    expect((await read())?.hasScores).toBe(true);
    await setHidden(t.db, who.items[0]);
    expect((await read())?.hasScores).toBe(false);
    await setHidden(t.db, who.items[0], false);
    await hideItem(t.db, who.items[0]);
    expect((await read())?.hasScores).toBe(false);
  });

  it('are out of reach for another company and after the course was deleted', async () => {
    const other = { ...actor, organisationId: await seedOrganisation(t.db) };
    expect(await save(weights(1, 2), OFF, other)).toBeNull();
    expect(await readCourseGrading(t.db, { ...who, ...other })).toBeUndefined();
    await t.db
      .update(courses)
      .set({ deletedAt: new Date(), published: false })
      .where(eq(courses.id, who.courseId));
    expect(await save(weights(1, 2), OFF)).toBeNull();
    expect(await events()).toEqual([]);
  });

  it.each([-1, 101])('never store a weight of %i', async (weight) => {
    await expect(
      t.db.update(courseItems).set({ gradeWeight: weight }).where(eq(courseItems.id, who.items[0])),
    ).rejects.toThrow();
  });

  it('are left out of a course that is one thing of its own, which counts whole', async () => {
    await t.db.execute(sql`delete from course_items where course_id = ${who.courseId}`);
    await t.db
      .update(courses)
      .set({ hasModules: false, kind: 'scorm', completionRule: 'content_reports' })
      .where(eq(courses.id, who.courseId));
    expect((await read())?.lessons).toMatchObject([{ id: who.courseId, weight: 1 }]);
  });
});
