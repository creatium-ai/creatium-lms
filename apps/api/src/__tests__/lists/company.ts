import { eq, inArray, sql } from 'drizzle-orm';
import { schema } from '@open-lms/db';
import { LINK_CONTENT, seedCourse } from '@open-lms/db/testing';
import { openWorld, type Actor, type World } from '../world.js';
import { ALIKE, idOf, KEPT, momentOf, nameOf, ROWS, skillNameOf, uniqueNameOf } from './alike.js';

const s = schema;
type Db = World['db'];
interface Row {
  id: string;
}

const each = <T>(make: (index: number) => T): T[] =>
  Array.from({ length: ROWS }, (_, i) => make(i));
const at = (index: number) => sql`${momentOf(index)}::timestamptz`;
const idsOf = (rows: Row[]): string[] => rows.map(({ id }) => id);

/** The ids of the rows as they were made, each at its number. */
export interface SeededRows {
  people: string[];
  groups: string[];
  courses: string[];
  deleted: string[];
  /** Everyone in the shared course in people order, followed by the learner's own enrollment. */
  enrolled: string[];
  paths: string[];
  items: string[];
  events: string[];
}

/** What the lists of the company are about: each has hundreds of rows with nothing to tell apart. */
export interface ListedCompany {
  world: World;
  organisationId: string;
  admin: Actor;
  /** In every course, group and learning path. */
  learner: Actor;
  /** Has everybody in it, and is given to every group. */
  course: string;
  /** A draft with recently removed lessons, with ties in removal time. */
  removedItemsCourse: string;
  /** Asked after that course. Everybody wrote something. */
  question: string;
  path: string;
  group: string;
  unit: string;
  rows: SeededRows;
}

async function seedPeople(db: Db, organisationId: string) {
  const rows = each((i) => ({
    organisationId,
    email: `someone${i}@example.test`,
    // Every ninth has no name and is listed by the address or last.
    displayName: i % 9 === 8 ? null : nameOf(i),
    status: ALIKE.statuses[i % 2],
    createdAt: at(i),
  }));
  return idsOf(await db.insert(s.users).values(rows).returning({ id: s.users.id }));
}

async function seedUnits(db: Db, organisationId: string) {
  const top = { organisationId, kind: 'division' as const, name: 'Everyone', source: 'sync' };
  const [unit] = await db.insert(s.orgUnits).values(top).returning();
  // Two units of one name under one parent come from a sync only.
  const rows = each((i) => ({ ...top, parentId: unit.id, sourceId: `u${i}`, name: nameOf(i) }));
  await db.insert(s.orgUnits).values(rows);
  return unit.id;
}

async function seedGroups(db: Db, organisationId: string, everyone: string[], learner: string) {
  const rows = each((i) => ({
    id: idOf(i),
    organisationId,
    name: uniqueNameOf(i),
    createdAt: at(i),
  }));
  const groups = idsOf(await db.insert(s.groups).values(rows).returning({ id: s.groups.id }));
  const mine = groups.map((groupId) => ({ organisationId, groupId, userId: learner }));
  const others = everyone.map((userId) => ({ organisationId, groupId: groups[KEPT], userId }));
  await db.insert(s.groupMembers).values([...mine, ...others]);
  return groups;
}

async function seedJobTitlesAndSkills(db: Db, organisationId: string) {
  const rowsNamed = (name: (index: number) => string) =>
    each((i) => ({ organisationId, name: name(i), createdAt: at(i) }));
  await db.insert(s.jobRoles).values(rowsNamed(uniqueNameOf));
  await db.insert(s.skills).values(rowsNamed(skillNameOf));
}

async function seedCourses(db: Db, organisationId: string) {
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
  return {
    courses: await made(each((i) => ({ id: idOf(i), ...row(i) }))),
    deleted: await made(each((i) => ({ ...row(i), published: false, deletedAt: at(i) }))),
  };
}

async function seedRemovedItems(db: Db, organisationId: string): Promise<string> {
  const courseId = await seedCourse(db, organisationId, {
    kind: null,
    contentUrl: null,
    completionRule: null,
    published: false,
    hasModules: true,
  });
  await db.insert(s.courseItems).values(
    each((index) => ({
      organisationId,
      courseId,
      kind: 'link' as const,
      title: nameOf(index),
      position: 0,
      contentUrl: LINK_CONTENT.contentUrl,
      completionRule: LINK_CONTENT.completionRule,
      removedAt: sql`now() - interval '1 day' + ${Math.floor(index / 30)} * interval '1 microsecond'`,
    })),
  );
  return courseId;
}

async function enrol(db: Db, organisationId: string, courses: string[], people: string[]) {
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

async function seedPaths(db: Db, organisationId: string, courseId: string) {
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

async function givePaths(db: Db, company: ListedCompany, paths: string[], groups: string[]) {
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

async function giveCourse(db: Db, { organisationId, course }: ListedCompany, groups: string[]) {
  const rows = groups.map((groupId, i) => ({
    organisationId,
    courseId: course,
    kind: 'group' as const,
    groupId,
    createdAt: at(i),
  }));
  await db.insert(s.enrolmentRules).values(rows);
}

/** Every second one is answered with a name. The others say neither who wrote nor when. */
async function seedSurvey(db: Db, company: ListedCompany, people: string[]) {
  const { organisationId, course: courseId, question: id } = company;
  const place = { organisationId, courseId };
  const questions = [{ id, kind: 'text' as const, text: 'What was missing?', options: [] }];
  await db.insert(s.courseSurveys).values({ ...place, enabled: true, withNames: true, questions });
  const rows = people.map((userId, i) => ({
    ...place,
    ...(i % 2 === 0 ? { userId, answeredAt: at(i) } : {}),
    shown: true,
    answers: { [id]: { text: uniqueNameOf(i) } },
  }));
  await db.insert(s.surveyAnswers).values(rows);
}

async function seedUnitPeople(db: Db, { organisationId, unit }: ListedCompany, people: string[]) {
  const places = people.map((userId) => ({ organisationId, orgUnitId: unit, userId }));
  await db.insert(s.orgUnitMembers).values(places);
  const roles = places.map((place) => ({ ...place, role: 'manager' as const }));
  await db.insert(s.roleAssignments).values(roles);
}

async function seedLibraryAndLog(db: Db, organisationId: string) {
  const { contentUrl, completionRule } = LINK_CONTENT;
  const items = each((i) => ({
    organisationId,
    title: nameOf(i),
    kind: 'link' as const,
    contentUrl,
    completionRule,
    createdAt: at(i),
  }));
  const events = each((i) => ({
    organisationId,
    actorType: 'person',
    actorId: crypto.randomUUID(),
    action: ALIKE.actions[i % 2],
    targetType: 'person',
    targetId: crypto.randomUUID(),
    details: {},
    createdAt: at(i),
  }));
  return {
    items: idsOf(
      await db.insert(s.libraryItems).values(items).returning({ id: s.libraryItems.id }),
    ),
    events: idsOf(
      await db.insert(s.auditEvents).values(events).returning({ id: s.auditEvents.id }),
    ),
  };
}

/**
 * One company where every list has hundreds of rows, many with one name and one time. Its people
 * stay signed in for as long as all lists take on a slow machine.
 */
export async function openListedCompany(): Promise<ListedCompany> {
  const world = await openWorld({ tokenLasts: '30m' });
  const { db, org: organisationId } = world;
  const [admin, learner] = [await world.actor(['admin']), await world.actor()];
  const people = await seedPeople(db, organisationId);
  const groups = await seedGroups(db, organisationId, people, learner.id);
  const { courses, deleted } = await seedCourses(db, organisationId);
  const removedItemsCourse = await seedRemovedItems(db, organisationId);
  const enrolled = await enrol(db, organisationId, courses, [learner.id, ...people]);
  const paths = await seedPaths(db, organisationId, courses[KEPT]);
  const unit = await seedUnits(db, organisationId);
  await seedJobTitlesAndSkills(db, organisationId);
  const { items, events } = await seedLibraryAndLog(db, organisationId);
  const rows = { people, groups, courses, deleted, enrolled, paths, items, events };
  const question = crypto.randomUUID();
  const about = { course: courses[KEPT], path: paths[KEPT], group: groups[KEPT], unit, question };
  const company = { world, organisationId, admin, learner, rows, removedItemsCourse, ...about };
  await seedSurvey(db, company, people);
  await seedUnitPeople(db, company, people);
  await givePaths(db, company, paths, groups);
  await giveCourse(db, company, groups);
  return company;
}
