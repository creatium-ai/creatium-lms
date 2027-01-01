import { and, eq, sql } from 'drizzle-orm';
import { type AuditActor, recordAudit } from '../../audit.js';
import { courseGroupMembers, courseGroups } from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { movedSince } from '../../moved-since.js';
import { changeGroups, type HeldCourse, requireRoom } from './hold.js';
import { putIn, takeOut } from './members.js';
import { CourseGroupsRefused } from './refused.js';

export interface NewCourseGroup {
  name: string;
  personIds: readonly string[];
}

/** What is left out stays. `was` is the name the sender saw. */
export interface CourseGroupChange {
  name?: string;
  was?: string;
  add?: readonly string[];
  remove?: readonly string[];
}

const sameName = (one: string, other: string): boolean => one === other;

async function makeGroups(held: HeldCourse, asked: readonly NewCourseGroup[]): Promise<string[]> {
  const { tx, actor, courseId } = held;
  await requireRoom(held, 'course_groups', asked.length);
  const made = await tx
    .insert(courseGroups)
    .values(asked.map(({ name }) => ({ name, courseId, organisationId: actor.organisationId })))
    .returning({ id: courseGroups.id });
  const ids = made.map(({ id }) => id);
  await putIn(
    held,
    asked.map(({ personIds }, at) => ({ groupId: ids[at], personIds })),
  );
  await recordAudit(
    tx,
    actor,
    asked.map(({ name, personIds }) => ({
      action: 'course.group_added' as const,
      targetId: courseId,
      details: { courseGroup: name, people: String(new Set(personIds).size) },
    })),
  );
  return ids;
}

/** Makes groups of one course with the people in them: all of it, or nothing. */
export const addCourseGroups = (
  db: Database,
  actor: AuditActor,
  courseId: string,
  groups: readonly NewCourseGroup[],
): Promise<string[]> => changeGroups(db, actor, courseId, (held) => makeGroups(held, groups));

const thisGroup = ({ courseId }: HeldCourse, groupId: string) =>
  and(eq(courseGroups.id, groupId), eq(courseGroups.courseId, courseId));

async function nameOf(held: HeldCourse, groupId: string): Promise<string> {
  const [group] = await held.tx
    .select({ name: courseGroups.name })
    .from(courseGroups)
    .where(thisGroup(held, groupId));
  if (!group) {
    throw new CourseGroupsRefused('no_group');
  }
  return group.name;
}

async function rename(held: HeldCourse, groupId: string, asked: CourseGroupChange) {
  const before = await nameOf(held, groupId);
  const { name = before, was } = asked;
  if (movedSince(sameName, before, { at: name, was })) {
    throw new CourseGroupsRefused('name_changed');
  }
  if (name !== before) {
    await held.tx.update(courseGroups).set({ name }).where(thisGroup(held, groupId));
  }
  return { name, before };
}

/** Another name, people in and people out, as one change. */
export const changeCourseGroup = (
  db: Database,
  actor: AuditActor,
  { courseId, groupId }: { courseId: string; groupId: string },
  change: CourseGroupChange,
): Promise<void> =>
  changeGroups(db, actor, courseId, async (held) => {
    const { name, before } = await rename(held, groupId, change);
    const added = await putIn(held, [{ groupId, personIds: change.add ?? [] }]);
    const removed = await takeOut(held, { groupId, personIds: change.remove ?? [] });
    if (name === before && added + removed === 0) {
      return;
    }
    await recordAudit(held.tx, actor, {
      action: 'course.group_changed',
      targetId: courseId,
      details: {
        courseGroup: name,
        ...(name === before ? {} : { previousCourseGroup: before }),
        peopleAdded: String(added),
        peopleRemoved: String(removed),
      },
    });
  });

/** Deletes a group. Its people stay in the course. `seen` is how many the caller saw in it. */
export const deleteCourseGroup = (
  db: Database,
  actor: AuditActor,
  { courseId, groupId }: { courseId: string; groupId: string },
  seen?: number,
): Promise<void> =>
  changeGroups(db, actor, courseId, async (held) => {
    const { tx } = held;
    const courseGroup = await nameOf(held, groupId);
    const [{ people }] = await tx
      .select({ people: sql<number>`count(*)::int` })
      .from(courseGroupMembers)
      .where(eq(courseGroupMembers.groupId, groupId));
    if (seen !== undefined && seen !== people) {
      throw new CourseGroupsRefused('people_moved');
    }
    await tx.delete(courseGroups).where(thisGroup(held, groupId));
    await recordAudit(tx, actor, {
      action: 'course.group_deleted',
      targetId: courseId,
      details: { courseGroup, people: String(people) },
    });
  });
