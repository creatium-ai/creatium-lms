import { eq } from 'drizzle-orm';
import { RULES } from '../../company-policies/__tests__/seeds.js';
import { turnCommunityOn } from '../../__tests__/community-seeds.js';
import { seedActor, seedSignedIn } from '../../__tests__/people.js';
import { seedOrganisation, type TestDb } from '../../__tests__/test-db.js';
import { myNotifications } from '../../notifications/index.js';
import { type PeoplePolicy } from '../../people/types.js';
import { auditEvents, enrolments } from '../../schema.js';
import { seedCourse } from '../../__tests__/course-seeds.js';
import { type CommunityMe, createCommunityPost, createCommunityReply } from '../index.js';

export { RULES };
/** Whoever may manage courses: in these tests an author and an IT admin. */
export const COURSE_RULE: PeoplePolicy = {
  ...RULES,
  mayAct: (roles) => roles.includes('author') || roles.includes('it_admin'),
};
export const RUNS = { company: RULES, courses: COURSE_RULE };
export const PAGE = { limit: 50 };

/** A company that has Community, with an admin and two people. */
export async function company(db: TestDb) {
  const organisationId = await seedOrganisation(db);
  await turnCommunityOn(db, organisationId);
  const person = async (displayName: string | null = 'Ana Ruiz'): Promise<CommunityMe> => ({
    organisationId,
    id: await seedSignedIn(db, organisationId, { displayName }),
  });
  const admin = await seedActor(db, organisationId, 'it_admin');
  return { organisationId, person, admin, ana: await person(), ben: await person('Ben Ode') };
}

/** A company with a course that Ana and Ben have, Cleo who has not, and somebody who runs courses. */
export async function withCourse(db: TestDb) {
  const all = await company(db);
  const { organisationId } = all;
  const courseId = await seedCourse(db, organisationId, { title: 'Baking' });
  const people = [all.ana, all.ben].map(({ id }) => ({ organisationId, courseId, userId: id }));
  await db.insert(enrolments).values(people);
  const author = await seedActor(db, organisationId, 'author');
  const tia: CommunityMe = { ...author, courseRule: COURSE_RULE, runsCourses: true };
  const rule = { courseRule: COURSE_RULE };
  const [ana, ben, cleo] = [all.ana, all.ben, await all.person('Cleo Park')];
  const inCourse = {
    ana: { ...ana, ...rule },
    ben: { ...ben, ...rule },
    cleo: { ...cleo, ...rule },
  };
  return { ...all, ...inCourse, courseId, author, tia };
}

const sure = <T extends { id: string }>(given: T, result: string): string => {
  if (result !== 'written') {
    throw new Error(result);
  }
  return given.id;
};

/** Writes a post that has to be there, and answers its id. */
export async function posted(
  db: TestDb,
  me: CommunityMe,
  title = 'Flour?',
  text = 'Where is it?',
  courseId?: string,
) {
  const given = { id: crypto.randomUUID(), title, text, courseId };
  return sure(given, await createCommunityPost(db, me, given));
}

export async function replied(db: TestDb, me: CommunityMe, postId: string, text = 'In the cellar') {
  const given = { id: crypto.randomUUID(), postId, text };
  return sure(given, await createCommunityReply(db, me, given));
}

/** The notices about Community, as the bell of this person has them. */
export const bellOf = async (db: TestDb, me: CommunityMe) =>
  (await myNotifications(db, me, PAGE)).map(({ title, opened, communityPostId }) => ({
    title,
    opened,
    postId: communityPostId,
  }));

export const actionsOf = async (db: TestDb, organisationId: string) =>
  (await db.select().from(auditEvents).where(eq(auditEvents.organisationId, organisationId)))
    .map(({ action }) => action)
    .filter((action) => action.startsWith('community.'));
