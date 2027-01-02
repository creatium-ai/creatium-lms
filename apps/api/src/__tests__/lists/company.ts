import { sql } from 'drizzle-orm';
import { schema } from '@open-lms/db';
import {
  aCourseBackup,
  ASSIGNMENT_ITEM,
  collectionItem,
  ENTRY_FIELDS,
  LINK_CONTENT,
  seedBadge,
  seedCompanyPolicy,
  seedCourse,
  seedEntry,
  seedItem,
  seedModule,
  seedSavedReport,
  seedSessionDate,
  SESSION_ITEM,
} from '@open-lms/db/testing';
import { openWorld, type Actor, type World } from '../world.js';
import { ALIKE, at, each, idOf, idsOf, KEPT, nameOf, skillNameOf, uniqueNameOf } from './alike.js';
import { seedCommunityLists } from './community-rows.js';
import {
  enrol,
  enrolSoonDue,
  giveCourse,
  givePaths,
  seedCourses,
  seedPaths,
} from './course-rows.js';
import { seedMessageLists } from './message-rows.js';
import { seedNotifications } from './notification-rows.js';
import { keepListSession } from './session.js';

const s = schema;
type Db = World['db'];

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
  questions: string[];
  events: string[];
  /** What people did in their courses. */
  steps: string[];
  notifications: string[];
  /** Course files that the LMS made by itself. */
  backups: string[];
  /** What the learner added to the collection. */
  entries: string[];
  posts: string[];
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
  /** A course and one date of its classroom session, with everybody on it. */
  session: [string, string];
  /** A published course where the learner added to a collection, and their attempt at it. */
  entries: { course: string; attempt: string };
  /** The learner handed in work for each of its assignments. */
  assignmentsCourse: string;
  /** Asked after that course. Everybody wrote something. */
  question: string;
  /** Everybody has it. */
  badge: string;
  /** Published, and accepted by every second person. */
  policy: string;
  report: string;
  path: string;
  group: string;
  unit: string;
  /** The learner's, with hundreds of messages. */
  conversation: string;
  /** A post of Community with hundreds of replies. */
  post: string;
  job: string;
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

async function seedJobTitlesAndSkills(db: Db, organisationId: string, people: string[]) {
  const rowsNamed = (name: (index: number) => string) =>
    each((i) => ({ organisationId, name: name(i), createdAt: at(i) }));
  const jobs = await db
    .insert(s.jobRoles)
    .values(rowsNamed(uniqueNameOf))
    .returning({ id: s.jobRoles.id });
  const skills = await db
    .insert(s.skills)
    .values(rowsNamed(skillNameOf))
    .returning({ id: s.skills.id });
  const jobRoleId = jobs[KEPT].id;
  const assigned = { organisationId, jobRoleId };
  await db.insert(s.learnerProfiles).values(people.map((userId) => ({ ...assigned, userId })));
  // Imported titles can have more targets than the editor can save at once.
  await db
    .insert(s.roleSkillTargets)
    .values(skills.map(({ id: skillId }) => ({ ...assigned, skillId, targetLevel: 3 })));
  return jobRoleId;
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

/** Everybody signed up for one date at a few moments only, and every second person waits. */
async function seedSession(
  db: Db,
  organisationId: string,
  people: string[],
): Promise<[string, string]> {
  const none = { kind: null, contentUrl: null, completionRule: null };
  const courseId = await seedCourse(db, organisationId, { ...none, hasModules: true });
  const module = await seedModule(db, { organisationId, courseId });
  const itemId = await seedItem(db, module, 0, SESSION_ITEM);
  const dateId = await seedSessionDate(db, { organisationId, itemId });
  const enrolled = await db
    .insert(s.enrolments)
    .values(people.map((userId) => ({ organisationId, courseId, userId })))
    .returning({ enrolmentId: s.enrolments.id });
  const begun = enrolled.map(({ enrolmentId }) => ({
    organisationId,
    enrolmentId,
    itemId,
    number: 2,
  }));
  const attempts = await db.insert(s.attempts).values(begun).returning({ id: s.attempts.id });
  await db.insert(s.sessionSignUps).values(
    attempts.map(({ id: attemptId }, i) => ({
      organisationId,
      dateId,
      attemptId,
      state: i % 2 === 0 ? ('going' as const) : ('waiting' as const),
      signedUpAt: at(i),
    })),
  );
  return [courseId, dateId];
}

/** Many entries of one learner in one collection, added at a few moments only. */
async function seedEntries(db: Db, organisationId: string, userId: string) {
  const none = { kind: null, contentUrl: null, completionRule: null };
  const course = await seedCourse(db, organisationId, { ...none, hasModules: true });
  const module = await seedModule(db, { organisationId, courseId: course });
  const itemId = await seedItem(db, module, 0, collectionItem());
  const [{ id: enrolmentId }] = await db
    .insert(s.enrolments)
    .values({ organisationId, courseId: course, userId })
    .returning();
  const first = await seedEntry(db, { organisationId, enrolmentId, itemId });
  await db.delete(s.collectionEntries).where(sql`id = ${first.entryId}`);
  const rows = each((i) => ({
    id: crypto.randomUUID(),
    organisationId,
    attemptId: first.attemptId,
    answers: [{ fieldId: ENTRY_FIELDS.name, label: 'Word', value: nameOf(i) }],
    approvedAt: at(i),
    createdAt: at(i),
  }));
  await db.insert(s.collectionEntries).values(rows);
  return { place: { course, attempt: first.attemptId }, ids: idsOf(rows) };
}

/** One learner with work for each of many assignments, handed in at a few moments only. */
async function seedHandIns(db: Db, organisationId: string, userId: string): Promise<string> {
  const none = { kind: null, contentUrl: null, completionRule: null };
  const courseId = await seedCourse(db, organisationId, { ...none, hasModules: true });
  const { id: moduleId } = await seedModule(db, { organisationId, courseId });
  const place = { organisationId, courseId, moduleId };
  const items = await db
    .insert(s.courseItems)
    .values(each((i) => ({ ...ASSIGNMENT_ITEM, ...place, title: nameOf(i), position: 0 })))
    .returning({ id: s.courseItems.id });
  const [enrolment] = await db
    .insert(s.enrolments)
    .values({ organisationId, courseId, userId })
    .returning();
  const begun = items.map(({ id: itemId }, i) => ({
    organisationId,
    enrolmentId: enrolment.id,
    itemId,
    number: i + 2,
  }));
  const attempts = await db.insert(s.attempts).values(begun).returning({ id: s.attempts.id });
  await db.insert(s.handIns).values(
    attempts.map(({ id: attemptId }, i) => ({
      id: crypto.randomUUID(),
      organisationId,
      attemptId,
      number: 1,
      format: 'text' as const,
      body: 'My plan',
      handedInAt: at(i),
    })),
  );
  return courseId;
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

async function seedAnnouncements(db: Db, { organisationId, course: courseId }: ListedCompany) {
  await db.insert(s.courseAnnouncements).values(
    each((i) => ({
      id: crypto.randomUUID(),
      organisationId,
      courseId,
      title: nameOf(i).slice(0, 80),
      text: 'A new lesson is here',
      createdAt: at(i),
    })),
  );
}

async function seedUnitPeople(db: Db, { organisationId, unit }: ListedCompany, people: string[]) {
  const places = people.map((userId) => ({ organisationId, orgUnitId: unit, userId }));
  await db.insert(s.orgUnitMembers).values(places);
  const roles = places.map((place) => ({ ...place, role: 'manager' as const }));
  await db.insert(s.roleAssignments).values(roles);
}

async function seedQuestions(db: Db, organisationId: string) {
  const rows = each((i) => ({
    organisationId,
    kind: 'text' as const,
    text: nameOf(i),
    options: [],
    accepted: ['Yes'],
    category: i % 2 === 0 ? 'Safety' : null,
    createdAt: at(i),
  }));
  return idsOf(await db.insert(s.questions).values(rows).returning({ id: s.questions.id }));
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
    actorType: 'person' as const,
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

async function seedBackups(db: Db, organisationId: string): Promise<string[]> {
  const rows = each((i) => ({
    ...aCourseBackup({ organisationId, title: nameOf(i) }),
    createdAt: at(i),
  }));
  return idsOf(await db.insert(s.courseBackups).values(rows).returning({ id: s.courseBackups.id }));
}

/** One step of each person in the shared course. */
async function seedLearningLog(db: Db, organisationId: string, courseId: string, people: string[]) {
  const rows = people.map((userId, i) => ({
    organisationId,
    userId,
    courseId,
    kind: i % 2 === 0 ? ('started' as const) : ('course_completed' as const),
    happenedAt: at(i),
  }));
  return idsOf(
    await db.insert(s.learningEvents).values(rows).returning({ id: s.learningEvents.id }),
  );
}

/**
 * One company where every list has hundreds of rows, many with one name and one time. Its people
 * stay signed in for as long as all lists take on a slow machine.
 */
export async function openListedCompany(): Promise<ListedCompany> {
  const world = await openWorld({ tokenLasts: '30m' });
  const { db, org: organisationId } = world;
  const admin = keepListSession(await world.actor(['admin']));
  const learner = keepListSession(await world.actor());
  const people = await seedPeople(db, organisationId);
  const groups = await seedGroups(db, organisationId, people, learner.id);
  const { courses, deleted } = await seedCourses(db, organisationId);
  const removedItemsCourse = await seedRemovedItems(db, organisationId);
  const enrolled = await enrol(db, organisationId, courses, [learner.id, ...people]);
  await enrolSoonDue(db, organisationId, people);
  const paths = await seedPaths(db, organisationId, courses[KEPT]);
  const unit = await seedUnits(db, organisationId);
  const job = await seedJobTitlesAndSkills(db, organisationId, [learner.id, ...people]);
  const { items, events } = await seedLibraryAndLog(db, organisationId);
  const questions = await seedQuestions(db, organisationId);
  const backups = await seedBackups(db, organisationId);
  const added = await seedEntries(db, organisationId, learner.id);
  const steps = await seedLearningLog(db, organisationId, courses[KEPT], people);
  const posts = await seedCommunityLists(db, { organisationId, people });
  const rows: SeededRows = {
    ...{ people, groups, courses, deleted, enrolled, paths, items, questions, events, backups },
    steps,
    notifications: [],
    entries: added.ids,
    posts,
  };
  const acceptedBy = people.filter((_, i) => i % 2 === 0);
  const policy = await seedCompanyPolicy(db, organisationId, { acceptedBy });
  const report = await seedSavedReport(db, organisationId, admin.id, {
    status: 'all',
    courseId: courses[KEPT],
  });
  const badge = await seedBadge(db, organisationId, { heldBy: people });
  const question = crypto.randomUUID();
  const writers = { organisationId, learner: learner.id, people };
  const conversation = await seedMessageLists(db, writers);
  const about = {
    course: courses[KEPT],
    path: paths[KEPT],
    group: groups[KEPT],
    unit,
    post: posts[KEPT],
    question,
    badge,
    policy,
    report,
    conversation,
  };
  const company = {
    world,
    organisationId,
    admin,
    learner,
    job,
    rows,
    removedItemsCourse,
    session: await seedSession(db, organisationId, people),
    entries: added.place,
    assignmentsCourse: await seedHandIns(db, organisationId, learner.id),
    ...about,
  };
  await seedSurvey(db, company, people);
  await seedAnnouncements(db, company);
  await seedNotifications(db, company);
  await seedUnitPeople(db, company, people);
  await givePaths(db, company, paths, groups);
  await giveCourse(db, company, groups);
  return company;
}
