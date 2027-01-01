import { and, asc, eq, ne } from 'drizzle-orm';
import { memberSortName } from '../../groups/member-lists.js';
import { courseGroups, courses, enrolments, users } from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { wholeOrganisation } from '../../unit-scope.js';
import { coversCourse } from '../lists.js';
import { MAX_COURSE_GROUPS } from './hold.js';
import { type CourseKey, type CoursePerson, standing } from './people.js';
import { CourseGroupsRefused } from './refused.js';

/** The most people one change puts in groups. */
export const MAX_PEOPLE_SPLIT = 500;

export interface SplitGroup {
  name: string;
  people: Pick<CoursePerson, 'id' | 'displayName' | 'email'>[];
}

/** "Group 1", "Group 2" and on, without the names the course has already. */
function freeNames(taken: readonly string[], count: number): string[] {
  const used = new Set(taken.map((name) => name.toLowerCase()));
  return Array.from({ length: count + used.size }, (_, at) => `Group ${at + 1}`)
    .filter((name) => !used.has(name.toLowerCase()))
    .slice(0, count);
}

/**
 * How everyone in the course would be split into this many new groups: by name, one after the
 * other, so no group has two people more than another. It saves nothing. People whose account is
 * turned off are left out.
 */
export async function splitCourse(
  db: Database,
  { organisationId, courseId }: CourseKey,
  into: number,
): Promise<SplitGroup[] | undefined> {
  const scope = wholeOrganisation(organisationId);
  if (!(await coversCourse(db, scope, courseId))) {
    return undefined;
  }
  const here = await db
    .select({ name: courseGroups.name })
    .from(courseGroups)
    .where(eq(courseGroups.courseId, courseId));
  if (here.length + into > MAX_COURSE_GROUPS) {
    throw new CourseGroupsRefused('too_many');
  }
  const people = await db
    .select({ id: users.id, displayName: users.displayName, email: users.email })
    .from(enrolments)
    .innerJoin(users, eq(users.id, enrolments.userId))
    .innerJoin(courses, eq(courses.id, enrolments.courseId))
    .where(and(standing({ organisationId, courseId }), ne(users.status, 'deactivated')))
    .orderBy(asc(memberSortName), asc(users.id))
    .limit(MAX_PEOPLE_SPLIT + 1);
  if (people.length > MAX_PEOPLE_SPLIT || people.length < into) {
    throw new CourseGroupsRefused(people.length < into ? 'too_few_people' : 'too_many_people');
  }
  return freeNames(
    here.map(({ name }) => name),
    into,
  ).map((name, at) => ({
    name,
    people: people.filter((_, index) => index % into === at),
  }));
}
