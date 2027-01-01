import { and, eq, inArray, isNull } from 'drizzle-orm';
import { type AuditActor, recordAudit } from '../../audit.js';
import { movedSince } from '../../moved-since.js';
import { courseGroups, courseGroupSetGroups, courseGroupSets, courseItems } from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { changeGroups, type HeldCourse, requireRoom } from './hold.js';
import { CourseGroupsRefused } from './refused.js';

export interface NewCourseGroupSet {
  name: string;
  groupIds: readonly string[];
}

/** What is left out stays. `was` is what the sender saw. */
export type CourseGroupSetChange = Partial<NewCourseGroupSet> & {
  was?: Partial<NewCourseGroupSet>;
};

interface SetPlace {
  courseId: string;
  setId: string;
}

const inOrder = (ids: readonly string[]): string =>
  ids
    .map((id) => id.toLowerCase())
    .sort()
    .join();
const sameGroups = (one: readonly string[], other: readonly string[]): boolean =>
  inOrder(one) === inOrder(other);
const sameName = (one: string, other: string): boolean => one === other;

/** The groups of the set from now on. Each must be one of this course. */
async function writeGroups(held: HeldCourse, setId: string, groupIds: readonly string[]) {
  const { tx, actor, courseId } = held;
  const here = await tx
    .select({ groupId: courseGroups.id })
    .from(courseGroups)
    .where(and(eq(courseGroups.courseId, courseId), inArray(courseGroups.id, [...groupIds])));
  if (here.length !== groupIds.length) {
    throw new CourseGroupsRefused('no_group');
  }
  await tx.delete(courseGroupSetGroups).where(eq(courseGroupSetGroups.setId, setId));
  const { organisationId } = actor;
  await tx
    .insert(courseGroupSetGroups)
    .values(here.map(({ groupId }) => ({ setId, groupId, courseId, organisationId })));
}

/** Puts several groups of one course under one name. */
export const addCourseGroupSet = (
  db: Database,
  actor: AuditActor,
  courseId: string,
  { name, groupIds }: NewCourseGroupSet,
): Promise<string> =>
  changeGroups(db, actor, courseId, async (held) => {
    const { tx } = held;
    await requireRoom(held, 'course_group_sets', 1);
    const [{ id }] = await tx
      .insert(courseGroupSets)
      .values({ name, courseId, organisationId: actor.organisationId })
      .returning({ id: courseGroupSets.id });
    await writeGroups(held, id, groupIds);
    await recordAudit(tx, actor, {
      action: 'course.group_set_added',
      targetId: courseId,
      details: { groupSet: name, groups: String(groupIds.length) },
    });
    return id;
  });

const thisSet = ({ courseId, setId }: SetPlace) =>
  and(eq(courseGroupSets.id, setId), eq(courseGroupSets.courseId, courseId));

async function setNow({ tx }: HeldCourse, place: SetPlace): Promise<NewCourseGroupSet> {
  const [set] = await tx
    .select({ name: courseGroupSets.name })
    .from(courseGroupSets)
    .where(thisSet(place));
  if (!set) {
    throw new CourseGroupsRefused('no_set');
  }
  const groups = await tx
    .select({ id: courseGroupSetGroups.groupId })
    .from(courseGroupSetGroups)
    .where(eq(courseGroupSetGroups.setId, place.setId));
  return { name: set.name, groupIds: groups.map(({ id }) => id) };
}

/** Another name or other groups for a set. */
export const changeCourseGroupSet = (
  db: Database,
  actor: AuditActor,
  place: SetPlace,
  { was = {}, ...asked }: CourseGroupSetChange,
): Promise<void> =>
  changeGroups(db, actor, place.courseId, async (held) => {
    const before = await setNow(held, place);
    const { name, groupIds } = { ...before, ...asked };
    if (movedSince(sameName, before.name, { at: name, was: was.name })) {
      throw new CourseGroupsRefused('name_changed');
    }
    if (movedSince(sameGroups, before.groupIds, { at: groupIds, was: was.groupIds })) {
      throw new CourseGroupsRefused('groups_changed');
    }
    if (name === before.name && sameGroups(groupIds, before.groupIds)) {
      return;
    }
    await held.tx.update(courseGroupSets).set({ name }).where(thisSet(place));
    if (asked.groupIds) {
      await writeGroups(held, place.setId, asked.groupIds);
    }
    await recordAudit(held.tx, actor, {
      action: 'course.group_set_changed',
      targetId: place.courseId,
      details: {
        groupSet: name,
        ...(name === before.name ? {} : { previousGroupSet: before.name }),
        groups: String(groupIds.length),
      },
    });
  });

/** A lesson for groups would be for nobody's without its set. One that was removed does not count. */
async function requireUnused({ tx }: HeldCourse, { courseId, setId }: SetPlace): Promise<void> {
  const usedBy = and(
    eq(courseItems.courseId, courseId),
    eq(courseItems.groupSetId, setId),
    isNull(courseItems.removedAt),
  );
  if ((await tx.$count(courseItems, usedBy)) > 0) {
    throw new CourseGroupsRefused('set_used');
  }
}

/** Deletes the name over the groups. The groups and their people stay. */
export const deleteCourseGroupSet = (
  db: Database,
  actor: AuditActor,
  place: SetPlace,
): Promise<void> =>
  changeGroups(db, actor, place.courseId, async (held) => {
    const { name, groupIds } = await setNow(held, place);
    await requireUnused(held, place);
    await held.tx.delete(courseGroupSets).where(thisSet(place));
    await recordAudit(held.tx, actor, {
      action: 'course.group_set_deleted',
      targetId: place.courseId,
      details: { groupSet: name, groups: String(groupIds.length) },
    });
  });
