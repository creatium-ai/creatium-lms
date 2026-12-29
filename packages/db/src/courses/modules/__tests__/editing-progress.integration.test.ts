import { afterAll, beforeAll, expect, it } from 'vitest';
import { seedInModules, type InModules } from '../../../__tests__/course-item-seeds.js';
import { seedCourse, unnamed } from '../../../__tests__/course-seeds.js';
import { dbNow, hoursFrom } from '../../../__tests__/learning-paths.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../../__tests__/test-db.js';
import { createEnrolmentRule } from '../../../enrolment-rules/index.js';
import { enrol, findMyCourse, launchItem, saveCourseModules, setPublished } from '../../index.js';

let t: OpenTestDb;
beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());

async function halfway() {
  const org = await seedOrganisation(t.db);
  const who = await seedInModules(t.db, org, [{ completionRule: 'on_open' }, {}]);
  await launchItem(t.db, { ...who, itemId: who.items[0] });
  expect(await findMyCourse(t.db, who)).toMatchObject({ course: { attempt: { progress: 0.5 } } });
  return who;
}

async function keepOnly(who: InModules, id: string) {
  const items = [{ id, title: 'Remaining lesson', description: null }];
  const modules = [{ id: who.module.id, title: 'Practice', items }];
  const saved = await saveCourseModules(t.db, unnamed(who.organisationId), {
    courseId: who.courseId,
    revision: 0,
    modules,
  });
  expect(saved.status).toBe('saved');
}

it('drops credit for a removed lesson instead of completing the lesson that remains', async () => {
  const who = await halfway();
  await keepOnly(who, who.items[1]);
  expect(await findMyCourse(t.db, who)).toMatchObject({
    status: 'found',
    course: { state: 'in_progress', completedAt: null, attempt: { progress: 0 } },
  });
});

it('starts the deadline on an existing follow-up only when the shorter course goes live', async () => {
  const who = await halfway();
  const actor = unnamed(who.organisationId);
  const courseId = await seedCourse(t.db, who.organisationId);
  const next = { organisationId: who.organisationId, courseId, userId: who.userId };
  await enrol(t.db, next);
  const dueAt = hoursFrom(await dbNow(t.db), 48);
  const rule = await createEnrolmentRule(t.db, actor, {
    courseId,
    target: { kind: 'course', afterCourseId: who.courseId },
    due: { kind: 'fixed', at: dueAt.toISOString() },
  });
  expect(rule.status).toBe('created');
  await setPublished(t.db, actor, who.courseId, false);
  await keepOnly(who, who.items[0]);
  expect(await findMyCourse(t.db, next)).toMatchObject({ course: { dueAt: null } });

  expect(await setPublished(t.db, actor, who.courseId, true)).toMatchObject({
    status: 'updated',
    finished: 1,
  });
  expect(await findMyCourse(t.db, next)).toMatchObject({ course: { dueAt } });
});
