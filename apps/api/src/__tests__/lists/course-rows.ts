import { eq, inArray, sql } from 'drizzle-orm';
import { schema as s } from '@open-lms/db';
import { LINK_CONTENT } from '@open-lms/db/testing';
import { at, each, idOf, idsOf, KEPT, nameOf, ROWS } from './alike.js';
import { type ListedCompany } from './company.js';

type Db = ListedCompany['world']['db'];

export async function seedCourses(db: Db, organisationId: string) {
  const row = (i: number) => ({
    ...LINK_CONTENT,
    organisationId,
    title: nameOf(i),
    description: 'Practice for every day',
    published: true,
    createdAt: at(i),
  });
  const made = async (rows: ReturnType<typeof row>[]) =>
    idsOf(await db.insert(s.courses).values(rows).returning({ id: s.courses.id }));
  const courses = await made(each((i) => ({ id: idOf(i), ...row(i) })));
  const offers = courses.map((courseId) => ({ organisationId, courseId, enabled: true }));
  await db.insert(s.courseCatalogSettings).values(offers);
  return {
    courses,
    deleted: await made(each((i) => ({ ...row(i), published: false, deletedAt: at(i) }))),
  };
}

export async function enrol(db: Db, organisationId: string, courses: string[], people: string[]) {
  const everyones = courses[KEPT];
  const learner = people[0];
  const dueOf = (i: number) => (i % 3 === 0 ? sql`now() - interval '1 day'` : null);
  const mine = courses.map((courseId, i) => ({ courseId, userId: learner, dueAt: dueOf(i) }));
  const others = people.slice(1).map((userId, i) => ({
    courseId: everyones,
    userId,
    dueAt: dueOf(i),
    completedAt: i % 4 === 0 ? sql`now()` : null,
  }));
  const rows = [...mine, ...others].map((row, i) => ({ ...row, organisationId, createdAt: at(i) }));
  const made = await db.insert(s.enrolments).values(rows).returning({ id: s.enrolments.id });
  return [...idsOf(made).slice(mine.length), made[KEPT].id];
}

/** Courses that everyone else has and that are due soon, so nobody finishes them in time. */
export async function enrolSoonDue(db: Db, organisationId: string, people: string[]) {
  const titles = ['Due soon', 'Due soon as well'];
  const made = await db
    .insert(s.courses)
    .values(titles.map((title) => ({ ...LINK_CONTENT, organisationId, title, published: true })))
    .returning({ id: s.courses.id });
  const dueAt = sql`now() + interval '5 days'`;
  for (const courseId of idsOf(made)) {
    const rows = people.map((userId, i) => ({
      organisationId,
      courseId,
      userId,
      dueAt,
      createdAt: at(i),
    }));
    await db.insert(s.enrolments).values(rows);
  }
}

export async function seedPaths(db: Db, organisationId: string, courseId: string) {
  const rows = each((i) => ({
    id: idOf(i),
    organisationId,
    title: nameOf(i),
    createdAt: at(i),
  }));
  const paths = await db.insert(s.learningPaths).values(rows).returning({ id: s.learningPaths.id });
  const lessons = paths.map(({ id }) => ({ organisationId, pathId: id, courseId, position: 0 }));
  await db.insert(s.learningPathCourses).values(lessons);
  return idsOf(paths);
}

export async function givePaths(db: Db, company: ListedCompany, paths: string[], groups: string[]) {
  const { organisationId, learner, path } = company;
  const kind = 'person' as const;
  const mine = paths.map((pathId, i) => ({
    pathId,
    kind,
    userId: learner.id,
    dueDays: i % 3 || null,
  }));
  const others = groups.map((groupId, i) => ({
    pathId: path,
    kind: 'group' as const,
    groupId,
    createdAt: at(i),
  }));
  const rows = [...mine, ...others].map((row) => ({ ...row, organisationId }));
  await db.insert(s.learningPathAssignments).values(rows);
  // An assignment ignores a deadline that already passed. Set the dates after it takes effect.
  const learners = s.learningPathLearners;
  const earlier = inArray(learners.userId, company.rows.people.slice(0, ROWS / 2));
  await db
    .update(learners)
    .set({
      dueAt: sql`case when ${earlier} then now() - interval '1 day' else now() + interval '3 days' end`,
    })
    .where(eq(learners.pathId, path));
}

export async function giveCourse(
  db: Db,
  { organisationId, course }: ListedCompany,
  groups: string[],
) {
  const rows = groups.map((groupId, i) => ({
    organisationId,
    courseId: course,
    kind: 'group' as const,
    groupId,
    createdAt: at(i),
  }));
  await db.insert(s.enrolmentRules).values(rows);
  // No course is in it, so it gives nobody anything.
  const ofCategory = rows.map(({ courseId: _course, ...row }) => ({ ...row, category: 'Listed' }));
  await db.insert(s.categoryRules).values(ofCategory);
}
