import { and, eq, sql } from 'drizzle-orm';
import { seedCourse } from '../../__tests__/course-seeds.js';
import {
  finishCourse,
  joinGroup,
  joinUnit,
  leaveGroup,
  setStatus,
} from '../../__tests__/enrolment-rules.js';
import { seedAssignment, seedPath } from '../../__tests__/learning-paths.js';
import { seedPerson, seedUnit, type TestDb } from '../../__tests__/test-db.js';
import { giveCoursesAfter } from '../../enrolment-rules/index.js';
import * as schema from '../../schema.js';

const { enrolmentRuleCoverage, enrolmentRules, enrolments, groups, learningPathCoverage } = schema;

const LONG_AGO = sql`now() - interval '100 days'`;

/**
 * Adds every way the database enrolls people by itself, as it looks after 100 days: rules and
 * paths for a group, for a unit with the ones inside it, for one person and for everyone, with due
 * dates that began long ago, and for whoever finishes a course. Someone was enrolled by hand, someone left, someone lost the course,
 * and someone's account is closed.
 */
export async function addRules(db: TestDb, organisationId: string) {
  const people: string[] = [];
  for (let i = 0; i < 6; i += 1) {
    people.push(await seedPerson(db, organisationId, { status: 'active' }));
  }
  const [inGroup, inUnit, left, closed, byHand, lost] = people;
  const place = (userId: string) => ({ organisationId, userId });
  const [group] = await db.insert(groups).values({ organisationId, name: 'New hires' }).returning();
  const top = await seedUnit(db, organisationId, { kind: 'division' });
  const inside = await seedUnit(db, organisationId, { parentId: top });
  const forAll = await seedCourse(db, organisationId);
  const forGroup = await seedCourse(db, organisationId);
  const forUnit = await seedCourse(db, organisationId);
  const inPath = await seedCourse(db, organisationId);
  const afterAll = await seedCourse(db, organisationId);
  await db
    .insert(enrolments)
    .values({ ...place(byHand), courseId: forGroup, dueAt: new Date('2027-03-01') });
  await db.insert(enrolmentRules).values([
    { organisationId, courseId: forAll, kind: 'organisation', dueDays: 30 },
    { organisationId, courseId: forGroup, kind: 'group', groupId: group.id, dueDays: 14 },
    {
      organisationId,
      courseId: forUnit,
      kind: 'unit',
      orgUnitId: top,
      includeDescendants: true,
      dueAt: new Date('2027-06-01'),
    },
    { organisationId, courseId: afterAll, kind: 'course', afterCourseId: forAll, dueDays: 7 },
  ]);
  await finishCourse(db, { ...place(inGroup), courseId: forAll });
  await giveCoursesAfter(db, { ...place(inGroup), courseId: forAll });
  const path = await seedPath(db, organisationId, [inPath, forGroup]);
  await seedAssignment(
    db,
    organisationId,
    path,
    { kind: 'group', groupId: group.id },
    { dueDays: 60 },
  );
  await seedAssignment(db, organisationId, path, { kind: 'person', userId: inUnit });
  for (const userId of [inGroup, left, closed]) {
    await joinGroup(db, place(userId), group.id);
  }
  await joinUnit(db, place(inUnit), inside);
  await leaveGroup(db, left, group.id);
  await setStatus(db, closed, 'deactivated');
  await db
    .update(enrolments)
    .set({ removedAt: new Date('2026-10-01'), byHand: true })
    .where(and(eq(enrolments.userId, lost), eq(enrolments.courseId, forAll)));
  await db.update(enrolmentRuleCoverage).set({ since: LONG_AGO });
  await db.update(learningPathCoverage).set({ since: LONG_AGO });
  return { group: group.id, forGroup, inGroup };
}
