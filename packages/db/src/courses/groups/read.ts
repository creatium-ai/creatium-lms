import { and, asc, eq, sql, type SQL } from 'drizzle-orm';
import { type PgColumn } from 'drizzle-orm/pg-core';
import {
  courseGroupMembers as members,
  courseGroups,
  courseGroupSetGroups,
  courseGroupSets,
} from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { personInScope, type UnitScope } from '../../unit-scope.js';
import { coversCourse } from '../lists.js';

export interface CourseGroupRecord {
  id: string;
  name: string;
  /** Each person once, and only those the reader may see. */
  people: number;
}
export type CourseGroupSetRecord = CourseGroupRecord & { groupIds: string[] };

export interface CourseGroupLists {
  groups: CourseGroupRecord[];
  sets: CourseGroupSetRecord[];
}

const PEOPLE = sql<number>`count(distinct ${members.userId})::int`;

/**
 * Who sees only some people is shown only groups with one of them in it: another group's name, or
 * a zero beside it, would say that there are people they do not see.
 */
const isShown = (scope: UnitScope): SQL | undefined =>
  scope.units === 'all' ? undefined : sql`count(${members.userId}) > 0`;

const groupsOf = (db: Database, scope: UnitScope, courseId: string) =>
  db
    .select({ id: courseGroups.id, name: courseGroups.name, people: PEOPLE })
    .from(courseGroups)
    .leftJoin(
      members,
      and(eq(members.groupId, courseGroups.id), personInScope(scope, members.userId)),
    )
    .where(
      and(
        eq(courseGroups.courseId, courseId),
        eq(courseGroups.organisationId, scope.organisationId),
      ),
    )
    .groupBy(courseGroups.id)
    .having(isShown(scope))
    .orderBy(asc(sql`lower(${courseGroups.name})`), asc(courseGroups.id));

const setsOf = (db: Database, scope: UnitScope, courseId: string) =>
  db
    .select({
      id: courseGroupSets.id,
      name: courseGroupSets.name,
      people: PEOPLE,
      groupIds: sql<
        string[]
      >`coalesce(json_agg(distinct ${courseGroupSetGroups.groupId}) filter (where ${courseGroupSetGroups.groupId} is not null), '[]')`,
    })
    .from(courseGroupSets)
    .leftJoin(courseGroupSetGroups, eq(courseGroupSetGroups.setId, courseGroupSets.id))
    .leftJoin(
      members,
      and(eq(members.groupId, courseGroupSetGroups.groupId), personInScope(scope, members.userId)),
    )
    .where(
      and(
        eq(courseGroupSets.courseId, courseId),
        eq(courseGroupSets.organisationId, scope.organisationId),
      ),
    )
    .groupBy(courseGroupSets.id)
    .having(isShown(scope))
    .orderBy(asc(sql`lower(${courseGroupSets.name})`), asc(courseGroupSets.id));

/** The groups and sets of a course by name. Undefined when the scope has no such course. */
export async function listCourseGroups(
  db: Database,
  scope: UnitScope,
  courseId: string,
): Promise<CourseGroupLists | undefined> {
  if (!(await coversCourse(db, scope, courseId))) {
    return undefined;
  }
  const groups = await groupsOf(db, scope, courseId);
  const shown = new Set(groups.map(({ id }) => id));
  const sets = await setsOf(db, scope, courseId);
  return {
    groups,
    sets: sets.map((set) => ({ ...set, groupIds: set.groupIds.filter((id) => shown.has(id)) })),
  };
}

const somebodyIn = (scope: UnitScope, groups: SQL): SQL | undefined =>
  scope.units === 'all'
    ? undefined
    : sql`exists (select 1 from ${members} where ${members.groupId} in (${groups})
        and ${personInScope(scope, members.userId)})`;

type Named = { id: PgColumn; courseId: PgColumn; organisationId: PgColumn };
interface Asked {
  courseId: string;
  id: string;
}

const isOne = ({ organisationId }: UnitScope, table: Named, { courseId, id }: Asked) =>
  and(eq(table.id, id), eq(table.courseId, courseId), eq(table.organisationId, organisationId));

/** The name of one group of this course, or nothing where the reader is not shown it. */
export async function courseGroupName(db: Database, scope: UnitScope, asked: Asked) {
  const [group] = await db
    .select({ name: courseGroups.name })
    .from(courseGroups)
    .where(and(isOne(scope, courseGroups, asked), somebodyIn(scope, sql`${courseGroups.id}`)));
  return group?.name as string | undefined;
}

/** The same for a set. */
export async function courseGroupSetName(db: Database, scope: UnitScope, asked: Asked) {
  const inSet = sql`select ${courseGroupSetGroups.groupId} from ${courseGroupSetGroups}
    where ${courseGroupSetGroups.setId} = ${asked.id}`;
  const [set] = await db
    .select({ name: courseGroupSets.name })
    .from(courseGroupSets)
    .where(and(isOne(scope, courseGroupSets, asked), somebodyIn(scope, inSet)));
  return set?.name as string | undefined;
}
