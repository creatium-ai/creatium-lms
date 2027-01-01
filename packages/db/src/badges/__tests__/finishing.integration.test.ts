import { and, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedBadge } from '../../__tests__/badge-seeds.js';
import { seedCourse } from '../../__tests__/course-seeds.js';
import { completeCourse, seedAssignment, seedPath } from '../../__tests__/learning-paths.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { badgeAwards, badges, enrolments, organisations } from '../../schema.js';
import { listMyBadges } from '../mine.js';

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
});
