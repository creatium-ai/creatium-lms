import { eq } from 'drizzle-orm';
import { schema } from '@open-lms/db';
import { finishCourse, seedPerson, seedUnit } from '@open-lms/db/testing';
import { type Company } from './company.js';

/** Something that happens outside every caller's part. */
interface Happening {
  happens: (company: Company) => Promise<unknown>;
  /** Reads that an admin gets another answer to after it. */
  tells: string[];
  /** Reads that everybody who has a course with them gets another answer to, by what they are for. */
  mates?: string[];
}

/**
 * Real course is for the whole company, so who joins has it at once, and the callers have it too.
 * People who have the same course may write to each other, and find each other there by name.
 */
const MATES = ['GET /me/messages/people (2)'];

const LATE = new Date('2026-01-15');

const enrol = ({ db, org }: Company, userId: string, courseIds: string[], dueAt?: Date) =>
  db
    .insert(schema.enrolments)
    .values(courseIds.map((courseId) => ({ organisationId: org, userId, courseId, dueAt })))
    // The group they joined may have brought one of them.
    .onConflictDoNothing();

/** In this order: a later one may need what an earlier one did. */
export const EVENTS: Record<string, Happening> = {
  'somebody joins the other team': {
    happens: async ({ db, org, outside }) => {
      const userId = await seedPerson(db, org, { displayName: 'Nils New', status: 'active' });
      const orgUnitId = outside.unit;
      await db.insert(schema.orgUnitMembers).values({ organisationId: org, orgUnitId, userId });
    },
    tells: ['GET /people', 'GET /org-units'],
    mates: MATES,
  },
  'a team is made below the other one': {
    happens: ({ db, org, outside }) =>
      seedUnit(db, org, { name: 'Far South', parentId: outside.unit }),
    tells: ['GET /org-units'],
  },
  'a group is made': {
    happens: ({ db, org }) =>
      db.insert(schema.groups).values({ organisationId: org, name: 'New group' }),
    tells: ['GET /groups'],
  },
  "others join a group the caller's people are in": {
    happens: ({ db, org, things, outside }) =>
      db
        .insert(schema.groupMembers)
        .values({ organisationId: org, groupId: things.group, userId: outside.sam }),
    tells: ['GET /groups', 'GET /groups/:id/members'],
  },
  "others get the courses the caller's people have": {
    happens: async (company) => {
      const { things, outside } = company;
      const same = [things.dividedCourse, things.playedCourse];
      await enrol(company, outside.sam, same, LATE);
      await enrol(company, outside.sue, same);
    },
    tells: [
      'GET /progress/courses',
      'GET /progress/learners/export',
      'GET /progress/summary',
      'GET /admin/overview',
    ],
  },
  'others get a course that only they have': {
    happens: (company) => enrol(company, company.outside.sam, [company.outside.course]),
    tells: ['GET /progress/courses', 'GET /progress/learners/export'],
  },
  'others start and finish': {
    happens: async ({ db, org, things, outside }) => {
      const { sam, sue } = outside;
      const courseId = things.course;
      const its = eq(schema.enrolments.userId, sam);
      const begun = await db.select().from(schema.enrolments).where(its);
      await db
        .insert(schema.attempts)
        .values(begun.map(({ id }) => ({ organisationId: org, enrolmentId: id })));
      await finishCourse(db, { organisationId: org, userId: sue, courseId });
      await db
        .insert(schema.learnerActivity)
        .values({ organisationId: org, userId: sam, lastActiveAt: new Date() });
    },
    tells: [
      'GET /progress/courses',
      'GET /progress/courses/:courseId/learners',
      'GET /progress/courses/:courseId/learners/export',
      'GET /progress/learners/export',
      'GET /progress/summary',
      'GET /admin/overview',
    ],
  },
  'others are put in a group of a course': {
    happens: ({ db, org, things, outside }) =>
      db.insert(schema.courseGroupMembers).values({
        organisationId: org,
        courseId: things.course,
        groupId: things.courseGroup,
        userId: outside.sue,
      }),
    tells: [
      'GET /courses/:courseId/groups',
      'GET /courses/:courseId/group-people',
      'GET /courses/:courseId/group-sets',
    ],
  },
  "others get the learning path the caller's people have": {
    happens: ({ db, org, things, outside }) =>
      db.insert(schema.learningPathAssignments).values(
        [outside.sam, outside.sue].map((userId) => ({
          organisationId: org,
          pathId: things.path,
          kind: 'person' as const,
          userId,
          dueAt: LATE,
        })),
      ),
    tells: [
      'GET /progress/learning-paths/:pathId',
      'GET /progress/learning-paths/:pathId/learners',
    ],
  },
  'others, their team and their group get new names': {
    happens: async ({ db, outside }) => {
      const { users, orgUnits, groups } = schema;
      // First of all in every list that goes by name.
      await db.update(users).set({ displayName: 'Aa Renamed' }).where(eq(users.id, outside.sam));
      await db.update(orgUnits).set({ name: 'Aa team' }).where(eq(orgUnits.id, outside.unit));
      await db.update(groups).set({ name: 'Aa group' }).where(eq(groups.id, outside.group));
    },
    tells: ['GET /people', 'GET /org-units', 'GET /groups', 'GET /progress/units'],
    mates: MATES,
  },
};
