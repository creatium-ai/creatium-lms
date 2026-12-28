import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { hideItem, seedInModules } from '../../__tests__/course-item-seeds.js';
import { deactivate, seedEnrolment } from '../../__tests__/course-seeds.js';
import { seedItem, seedModule } from '../../__tests__/module-seeds.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  seedUnit,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { attempts, courses, enrolments, orgUnitMembers } from '../../schema.js';
import { wholeOrganisation } from '../../unit-scope.js';
import { lessonReport } from '../lesson-report.js';

let t: OpenTestDb;
let organisationId: string;

beforeAll(async () => {
  t = await openTestDb();
  organisationId = await seedOrganisation(t.db);
});

afterAll(async () => {
  await t.close();
});

it('orders current lessons, including untouched ones, and counts only people in scope', async () => {
  const { db } = t;
  const first = await seedInModules(db, organisationId, [
    { title: 'Intro' },
    {},
    { title: 'Read' },
  ]);
  const { courseId, items, userId } = first;
  await hideItem(db, items[1]);
  const last = await seedModule(db, { organisationId, courseId }, 1);
  const review = await seedItem(db, last, 0, { title: 'Review' });
  const team = await seedUnit(db, organisationId);
  const member = { organisationId, userId, orgUnitId: team };
  await db.insert(orgUnitMembers).values([member, { ...member, source: 'hr' }]);
  const outside = await seedPerson(db, organisationId, { status: 'active' });
  const [other] = await db
    .insert(enrolments)
    .values({ organisationId, courseId, userId: outside })
    .returning();
  const completedAt = new Date();
  await db.insert(attempts).values([
    { organisationId, enrolmentId: first.id, number: 2, itemId: items[0], completedAt },
    { organisationId, enrolmentId: first.id, number: 3, itemId: items[2] },
    { organisationId, enrolmentId: other.id, number: 2, itemId: items[0], completedAt },
    { organisationId, enrolmentId: other.id, number: 3, itemId: items[2], completedAt },
  ]);

  const scope = wholeOrganisation(organisationId);
  const rows = await lessonReport(db, { scope, courseId });
  expect(rows).toEqual([
    { id: items[0], title: 'Intro', moduleTitle: 'Module 1', started: 2, finished: 2 },
    { id: items[2], title: 'Read', moduleTitle: 'Module 1', started: 2, finished: 1 },
    { id: review, title: 'Review', moduleTitle: 'Module 2', started: 0, finished: 0 },
  ]);
  const mine = await lessonReport(db, { scope: { organisationId, units: [team] }, courseId });
  expect(mine).toMatchObject([
    { started: 1, finished: 1 },
    { started: 1, finished: 0 },
    { started: 0, finished: 0 },
  ]);
  expect(await lessonReport(db, { scope, courseId, unitId: team })).toEqual(mine);
  await deactivate(db, outside);
  expect(await lessonReport(db, { scope, courseId })).toEqual(mine);
  await db.update(enrolments).set({ removedAt: new Date() }).where(eq(enrolments.id, first.id));
  expect((await lessonReport(db, { scope, courseId }))?.map((row) => row.started)).toEqual([
    0, 0, 0,
  ]);
});

it('counts a single lesson once across retries and respects the course status filter', async () => {
  const { db } = t;
  const { courseId, id } = await seedEnrolment(db, organisationId, { title: 'Guide' });
  const request = { scope: wholeOrganisation(organisationId), courseId };
  const attempt = { organisationId, enrolmentId: id };
  await db.insert(attempts).values([attempt, { ...attempt, number: 2, completedAt: new Date() }]);
  await db.update(enrolments).set({ completedAt: new Date() }).where(eq(enrolments.id, id));
  expect(await lessonReport(db, request)).toEqual([
    { id: courseId, title: 'Guide', moduleTitle: null, started: 1, finished: 1 },
  ]);
  expect(await lessonReport(db, { ...request, status: 'not_finished' })).toMatchObject([
    { started: 0, finished: 0 },
  ]);
});

it('keeps recorded lesson progress when access has ended', async () => {
  const { db } = t;
  const { courseId, id } = await seedEnrolment(db, organisationId);
  await db.insert(attempts).values({ organisationId, enrolmentId: id });
  await db
    .update(enrolments)
    .set({ endsAt: new Date(Date.now() - 1000) })
    .where(eq(enrolments.id, id));
  const scope = wholeOrganisation(organisationId);
  expect(await lessonReport(db, { scope, courseId })).toMatchObject([{ started: 1, finished: 0 }]);
});

it('distinguishes an empty course from deleted courses and courses outside the scope', async () => {
  const { db } = t;
  const { courseId } = await seedInModules(db, organisationId, []);
  const scope = wholeOrganisation(organisationId);
  expect(await lessonReport(db, { scope, courseId })).toEqual([]);
  const other = wholeOrganisation(await seedOrganisation(db));
  expect(await lessonReport(db, { scope: other, courseId })).toBeUndefined();
  const team = await seedUnit(db, organisationId);
  expect(
    await lessonReport(db, { scope: { organisationId, units: [team] }, courseId }),
  ).toBeUndefined();
  await db
    .update(courses)
    .set({ deletedAt: new Date(), published: false })
    .where(eq(courses.id, courseId));
  expect(await lessonReport(db, { scope, courseId })).toBeUndefined();
});
