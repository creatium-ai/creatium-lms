import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import { memberSortName, nextOf, searching } from '../../groups/member-lists.js';
import { afterPosition } from '../../groups/read.js';
import { type GroupFilter, type GroupListPosition } from '../../groups/types.js';
import { courseGroupMembers, courses, enrolments, users } from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { wholeOrganisation } from '../../unit-scope.js';
import { coversCourse } from '../lists.js';
import { notDeleted } from '../not-deleted.js';

export interface CoursePerson {
  id: string;
  displayName: string | null;
  email: string;
  /** Whether they are in the group that was asked about. */
  inGroup: boolean;
}

export interface CoursePeople {
  people: CoursePerson[];
  next: GroupListPosition | null;
}

export interface CourseKey {
  organisationId: string;
  courseId: string;
}

/** Who is in the course now. */
export const standing = ({ organisationId, courseId }: CourseKey) =>
  and(
    eq(enrolments.courseId, courseId),
    eq(enrolments.organisationId, organisationId),
    isNull(enrolments.removedAt),
    notDeleted,
  );

const inThis = (groupId: string | undefined) =>
  groupId === undefined
    ? sql<boolean>`false`
    : sql<boolean>`exists (select 1 from ${courseGroupMembers} where ${and(
        eq(courseGroupMembers.groupId, groupId),
        eq(courseGroupMembers.userId, users.id),
        eq(courseGroupMembers.courseId, enrolments.courseId),
      )})`;

/** A page of the people in a course by name, to put in a group. Undefined without such a course. */
export async function listCoursePeople(
  db: Database,
  key: CourseKey & { groupId?: string },
  { search, after, limit }: GroupFilter,
): Promise<CoursePeople | undefined> {
  if (!(await coversCourse(db, wholeOrganisation(key.organisationId), key.courseId))) {
    return undefined;
  }
  const rows = await db
    .select({
      id: users.id,
      displayName: users.displayName,
      email: users.email,
      inGroup: inThis(key.groupId),
      sortName: memberSortName,
    })
    .from(enrolments)
    .innerJoin(users, eq(users.id, enrolments.userId))
    .innerJoin(courses, eq(courses.id, enrolments.courseId))
    .where(
      and(
        standing(key),
        searching(search),
        ...afterPosition(memberSortName, sql`${users.id}`, after),
      ),
    )
    .orderBy(asc(memberSortName), asc(users.id))
    .limit(limit + 1);
  const { shown, next } = nextOf(rows, limit);
  return { people: shown.map(({ sortName: _sortName, ...person }) => person), next };
}
