import { and, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedBadge } from '../../__tests__/badge-seeds.js';
import { seedCourse } from '../../__tests__/course-seeds.js';
import {
  completeCourse,
  dropAssignment,
  seedAssignment,
  seedPath,
  setCourses,
} from '../../__tests__/learning-paths.js';
import { seedActor } from '../../__tests__/people.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import {
  badgeAwards,
  badgeGoals,
  badges,
  courses,
  enrolments,
  learningPathCourses,
  organisations,
} from '../../schema.js';
import { listMyBadges } from '../mine.js';
import { giveBadge, takeBadgeBack } from '../people.js';
import { RULES } from './seeds.js';

let t: OpenTestDb;
let org: string;
let person: string;
let course: string;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  person = await seedPerson(t.db, org);
  course = await seedCourse(t.db, org);
});

const names = async () =>
  (await listMyBadges(t.db, { organisationId: org, userId: person })).map(({ name }) => name);
const enrol = (courseId = course) =>
  t.db.insert(enrolments).values({ organisationId: org, userId: person, courseId });
const undo = (courseId = course) =>
  t.db
    .update(enrolments)
    .set({ completedAt: null })
    .where(and(eq(enrolments.userId, person), eq(enrolments.courseId, courseId)));
/** Enrolled, and then finished. */
async function finish(courseId = course): Promise<void> {
  await enrol(courseId);
  await completeCourse(t.db, person, courseId);
}

describe('finishing a course', () => {
  it('gives its badge once, and no other', async () => {
    const other = await seedCourse(t.db, org);
    await seedBadge(t.db, org, { name: 'This', courseId: course });
    await seedBadge(t.db, org, { name: 'Other', courseId: other });
    await seedBadge(t.db, org, { name: 'By hand' });
    await enrol();
    expect(await names()).toEqual([]);
    await completeCourse(t.db, person, course);
    await completeCourse(t.db, person, course);
    expect(await names()).toEqual(['This']);
    const [award] = await t.db.select().from(badgeAwards).where(eq(badgeAwards.userId, person));
    expect(award).toMatchObject({ earnedBy: course, takenBackAt: null });
  });

  it('gives nothing while the badge is off or the company is closed', async () => {
    const badgeId = await seedBadge(t.db, org, { courseId: course, active: false });
    await finish();
    expect(await names()).toEqual([]);
    await undo();
    await t.db.update(badges).set({ active: true }).where(eq(badges.id, badgeId));
    await t.db.update(organisations).set({ closedAt: new Date() }).where(eq(organisations.id, org));
    await completeCourse(t.db, person, course);
    expect(await names()).toEqual([]);
  });

  it('takes the badge back when the completion is undone, and gives it again after', async () => {
    await seedBadge(t.db, org, { courseId: course });
    await finish();
    await undo();
    expect(await names()).toEqual([]);
    await completeCourse(t.db, person, course);
    expect(await names()).toEqual(['First aid']);
  });

  it('leaves a badge that an admin gave by hand when the completion is undone', async () => {
    await seedBadge(t.db, org, { courseId: course, heldBy: [person] });
    await finish();
    await undo();
    expect(await names()).toEqual(['First aid']);
  });

  it('gives nothing to somebody who was taken off the course', async () => {
    await seedBadge(t.db, org, { courseId: course });
    await enrol();
    await t.db
      .update(enrolments)
      .set({ removedAt: new Date() })
      .where(eq(enrolments.userId, person));
    await completeCourse(t.db, person, course);
    expect(await names()).toEqual([]);
  });

  it('leaves a badge whose goal is another course by now, when that is finished too', async () => {
    const other = await seedCourse(t.db, org);
    const badgeId = await seedBadge(t.db, org, { courseId: course });
    await finish();
    await finish(other);
    await t.db.update(badgeGoals).set({ courseId: other }).where(eq(badgeGoals.badgeId, badgeId));
    await undo();
    expect(await names()).toEqual(['First aid']);
    await undo(other);
    expect(await names()).toEqual([]);
  });

  it('is never lost because a badge could not be given', async () => {
    await seedBadge(t.db, org, { courseId: course });
    await t.db.execute(
      sql`alter table badge_awards add constraint no_more check (false) not valid`,
    );
    try {
      await finish();
    } finally {
      await t.db.execute(sql`alter table badge_awards drop constraint no_more`);
    }
    const [row] = await t.db.select().from(enrolments).where(eq(enrolments.userId, person));
    expect(row.completedAt).not.toBeNull();
    expect(await names()).toEqual([]);
  });
});

describe('finishing a learning path', () => {
  let second: string;
  let path: string;
  beforeEach(async () => {
    second = await seedCourse(t.db, org);
    path = await seedPath(t.db, org, [course, second]);
    await seedBadge(t.db, org, { name: 'Path', pathId: path });
  });
  const assign = () => seedAssignment(t.db, org, path, { kind: 'person', userId: person });

  it('gives its badge with the last course, and takes it back with any of them', async () => {
    await assign();
    await completeCourse(t.db, person, course);
    expect(await names()).toEqual([]);
    await completeCourse(t.db, person, second);
    expect(await names()).toEqual(['Path']);
    await undo(second);
    expect(await names()).toEqual([]);
  });

  it('gives nothing to somebody who is not on the path', async () => {
    await finish(course);
    await finish(second);
    expect(await names()).toEqual([]);
  });

  it('gives it at once to somebody who had finished all of it before', async () => {
    await finish(course);
    await finish(second);
    await assign();
    expect(await names()).toEqual(['Path']);
  });

  it('does not wait for a course that nobody can open', async () => {
    const draft = await seedCourse(t.db, org, { published: false });
    const withDraft = await seedPath(t.db, org, [course, draft]);
    await seedBadge(t.db, org, { name: 'Draft', pathId: withDraft });
    await seedAssignment(t.db, org, withDraft, { kind: 'person', userId: person });
    await completeCourse(t.db, person, course);
    expect(await names()).toEqual(['Draft']);
  });

  const publish = (courseId: string, published: boolean) =>
    t.db.update(courses).set({ published }).where(eq(courses.id, courseId));

  it('gives it when the one course that was missing is taken out or unpublished', async () => {
    await assign();
    await completeCourse(t.db, person, course);
    await publish(second, false);
    expect(await names()).toEqual(['Path']);

    const third = await seedCourse(t.db, org);
    const other = await seedPath(t.db, org, [course, third]);
    await seedBadge(t.db, org, { name: 'Other', pathId: other });
    await seedAssignment(t.db, org, other, { kind: 'person', userId: person });
    expect(await names()).toEqual(['Path']);
    await t.db.delete(learningPathCourses).where(eq(learningPathCourses.courseId, third));
    expect((await names()).sort()).toEqual(['Other', 'Path']);
  });

  it('gives it when a path without courses gets ones that were finished before', async () => {
    await finish(course);
    const empty = await seedPath(t.db, org);
    await seedBadge(t.db, org, { name: 'Empty', pathId: empty });
    await seedAssignment(t.db, org, empty, { kind: 'person', userId: person });
    expect(await names()).toEqual([]);
    await setCourses(t.db, org, empty, [course]);
    expect(await names()).toEqual(['Empty']);
  });

  it('gives it when a finished course joins a path that had only an unpublished one', async () => {
    await finish(course);
    const draft = await seedCourse(t.db, org, { published: false });
    const closed = await seedPath(t.db, org, [draft]);
    await seedBadge(t.db, org, { name: 'Closed', pathId: closed });
    await seedAssignment(t.db, org, closed, { kind: 'person', userId: person });
    expect(await names()).toEqual([]);
    await t.db
      .insert(learningPathCourses)
      .values({ organisationId: org, pathId: closed, courseId: course, position: 1 });
    expect(await names()).toEqual(['Closed']);
  });

  it('does not take a path for complete while it is being saved', async () => {
    await assign();
    await completeCourse(t.db, person, course);
    await t.db.transaction((tx) =>
      setCourses(tx as unknown as typeof t.db, org, path, [second, course]),
    );
    expect(await names()).toEqual([]);
  });

  it('leaves it when a course is undone that the path does not wait for', async () => {
    await assign();
    await completeCourse(t.db, person, course);
    await completeCourse(t.db, person, second);
    await publish(second, false);
    await undo(second);
    expect(await names()).toEqual(['Path']);
  });

  it('comes only by hand once an admin took it back', async () => {
    const given = await assign();
    await completeCourse(t.db, person, course);
    await completeCourse(t.db, person, second);
    const admin = await seedActor(t.db, org, 'it_admin');
    const [{ badgeId }] = await t.db
      .select()
      .from(badgeAwards)
      .where(eq(badgeAwards.userId, person));
    const whom = { badgeId, userId: person };
    expect(await takeBadgeBack(t.db, admin, RULES, whom)).toEqual({ ok: true });
    await dropAssignment(t.db, given);
    await assign();
    await undo(second);
    await completeCourse(t.db, person, second);
    expect(await names()).toEqual([]);
    expect(await giveBadge(t.db, admin, RULES, whom)).toEqual({ ok: true });
    expect(await names()).toEqual(['Path']);
  });
});
