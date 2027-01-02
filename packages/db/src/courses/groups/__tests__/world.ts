import { asc, eq } from 'drizzle-orm';
import { type AuditActor } from '../../../audit.js';
import { seedCourse, unnamed } from '../../../__tests__/course-seeds.js';
import { seedOrganisation, seedPerson, type TestDb } from '../../../__tests__/test-db.js';
import { auditEvents, courseGroupMembers, enrolments, users } from '../../../schema.js';
import { CourseGroupsRefused } from '../refused.js';

/** A course with Ada, Bo, Cy and Dee in it. */
export interface Classroom {
  org: string;
  actor: AuditActor;
  courseId: string;
  people: Record<string, string>;
}

export async function seedClassroom(db: TestDb): Promise<Classroom> {
  const org = await seedOrganisation(db);
  const courseId = await seedCourse(db, org);
  const people: Record<string, string> = {};
  for (const displayName of ['Ada', 'Bo', 'Cy', 'Dee']) {
    const userId = await seedPerson(db, org, { displayName, status: 'active' });
    people[displayName] = userId;
    await db.insert(enrolments).values({ organisationId: org, courseId, userId });
  }
  return { org, actor: unnamed(org), courseId, people };
}

/** The names of who is in a group, in order. */
export async function namesIn(db: TestDb, groupId: string): Promise<(string | null)[]> {
  const rows = await db
    .select({ name: users.displayName })
    .from(courseGroupMembers)
    .innerJoin(users, eq(users.id, courseGroupMembers.userId))
    .where(eq(courseGroupMembers.groupId, groupId))
    .orderBy(asc(users.displayName));
  return rows.map(({ name }) => name);
}

/** Why a change was refused, or `done`. */
export const whyNot = (change: Promise<unknown>): Promise<string> =>
  change.then(
    () => 'done',
    (error: unknown) => {
      if (error instanceof CourseGroupsRefused) {
        return error.why;
      }
      throw error;
    },
  );

/** What the log has about the groups of a company's courses, oldest first. */
export async function recorded(db: TestDb, org: string) {
  const rows = await db
    .select({ action: auditEvents.action, details: auditEvents.details })
    .from(auditEvents)
    .where(eq(auditEvents.organisationId, org))
    .orderBy(asc(auditEvents.createdAt));
  return rows
    .filter(({ action }) => action.startsWith('course.group'))
    .map(({ action, details }) => [action, details]);
}
