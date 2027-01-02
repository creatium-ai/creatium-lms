import { asc, type SQL, sql, type SQLWrapper } from 'drizzle-orm';
import {
  courseGroupMembers as members,
  courseGroups,
  courseGroupSetGroups,
  type GroupModeName,
} from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { wholeOrganisation } from '../../unit-scope.js';
import { coversCourse } from '../lists.js';
import { rowsOf } from '../raw.js';
import { type CourseKey } from './people.js';

/*
 * Whose work somebody sees in a lesson that groups do each by itself, or in which they look at each
 * other's. It is worked out from who is in which group now, and nothing of it is kept with the work.
 * So another choice for the lesson, or another group for a person, loses nothing: what somebody did
 * goes where they go.
 *
 * How a lesson of another kind uses it, such as a poll or a peer review:
 * 1. Take `groupMode` and `groupSetId` of its row in `course_items`. They are there for every kind.
 * 2. Put `isShared(lesson, caller, author)` with "and" to what others may read anyway, where
 *    `author` is the column with whose work it is. What is the caller's own is for the lesson to
 *    add with "or": nobody needs a group for that.
 * 3. A peer review asks the same before it gives somebody a piece of work to look at, and a poll
 *    counts only the answers it is true for. People who may see progress are not asked about: they
 *    see all groups.
 * 4. Say who it is for with `groupsSeen`, and let its author choose as the collection does.
 * 5. Another choice can open a lesson up. Keep with the work what its writer was told, as an entry of
 *    a collection keeps `ownGroup`, and ask `shareGroup` about it.
 */

/** What an author chose for a lesson. Without a mode everybody is together. */
export interface GroupsOfLesson {
  groupMode: GroupModeName | null;
  /** Null with a mode: the set is gone, so nobody has a group here. */
  groupSetId: string | null;
}

type SetId = string | SQLWrapper;

const groupsIn = (setId: SetId): SQL => sql`select ${courseGroupSetGroups.groupId}
  from ${courseGroupSetGroups} where ${courseGroupSetGroups.setId} = ${setId}::uuid`;

const groupsOf = (setId: SetId, person: SQLWrapper): SQL => sql`select ${members.groupId}
  from ${members} where ${members.userId} = ${person} and ${members.groupId} in (${groupsIn(setId)})`;

/** Whether the caller and `author` are in the same group of the set now. Nobody is in one that is gone. */
export const shareGroup = (setId: SetId, callerId: string, author: SQLWrapper): SQL =>
  sql`exists (${groupsOf(setId, sql`${callerId}::uuid`)} intersect ${groupsOf(setId, author)})`;

/**
 * Whether the groups let `callerId` see the work of `author`. Undefined where everybody is together,
 * which limits nothing. Somebody without a group shares with nobody, and nobody with them.
 */
export function isShared(
  { groupMode, groupSetId }: GroupsOfLesson,
  callerId: string,
  author: SQLWrapper,
): SQL | undefined {
  if (groupMode === null) {
    return undefined;
  }
  if (groupSetId === null) {
    return sql`false`;
  }
  if (groupMode === 'apart') {
    return shareGroup(groupSetId, callerId, author);
  }
  const mine = groupsOf(groupSetId, sql`${callerId}::uuid`);
  return sql`(exists (${mine}) and exists (${groupsOf(groupSetId, author)}))`;
}

/** Whether `author` is in one of the groups of the lesson. It only narrows what `isShared` allows. */
export const isInGroup = (
  { groupSetId }: GroupsOfLesson,
  author: SQLWrapper,
  groupId: string,
): SQL =>
  groupSetId === null ? sql`false` : sql`${groupId}::uuid in (${groupsOf(groupSetId, author)})`;

export interface SeenGroup {
  id: string;
  name: string;
  mine: boolean;
}

/** The groups whose work somebody sees, their own first. None for somebody without a group. */
export async function groupsSeen(
  db: Database,
  { groupMode, groupSetId }: GroupsOfLesson,
  callerId: string,
): Promise<SeenGroup[]> {
  if (groupMode === null || groupSetId === null) {
    return [];
  }
  const all = await db
    .select({
      id: courseGroups.id,
      name: courseGroups.name,
      mine: sql<boolean>`${courseGroups.id} in (${groupsOf(groupSetId, sql`${callerId}::uuid`)})`,
    })
    .from(courseGroups)
    .where(sql`${courseGroups.id} in (${groupsIn(groupSetId)})`)
    .orderBy(asc(sql`lower(${courseGroups.name})`), asc(courseGroups.id));
  const mine = all.filter((group) => group.mine);
  const others = all.filter((group) => !group.mine);
  return groupMode === 'visible' && mine.length > 0 ? [...mine, ...others] : mine;
}

export interface GroupSetChoice {
  id: string;
  name: string;
  /** People of the course who are in none of its groups, for who may see how everyone is doing. */
  withoutGroup?: number;
}

const WITHOUT_GROUP = sql`, (
  select count(*)::int from enrolments e
  where e.course_id = s.course_id and e.removed_at is null and not exists (
    select 1 from course_group_members m
    join course_group_set_groups g on g.group_id = m.group_id and g.set_id = s.id
    where m.user_id = e.user_id)
) as "withoutGroup"`;

/** The sets of a course an author can choose for a lesson, by name. Undefined without the course. */
export async function groupSetChoices(
  db: Database,
  { organisationId, courseId }: CourseKey,
  { counted }: { counted: boolean },
): Promise<GroupSetChoice[] | undefined> {
  if (!(await coversCourse(db, wholeOrganisation(organisationId), courseId))) {
    return undefined;
  }
  return rowsOf<GroupSetChoice>(
    db,
    sql`select s.id::text as "id", s.name as "name" ${counted ? WITHOUT_GROUP : sql``}
        from course_group_sets s
        where s.course_id = ${courseId} and s.organisation_id = ${organisationId}
        order by lower(s.name), s.id`,
  );
}
