import { sql } from 'drizzle-orm';
import { check, foreignKey, index, text, uuid, type AnyPgColumn } from 'drizzle-orm/pg-core';
import { courseGroupSets } from './course-groups.js';

/** How the groups of a course do a lesson. Without one everybody is together. */
export const GROUP_MODES = ['apart', 'visible'] as const;
export type GroupModeName = (typeof GROUP_MODES)[number];

/** For a lesson of every kind, though only some kinds ask for it. */
export const groupColumns = () => ({
  /** `apart`: each group by itself. `visible`: they look at each other's. */
  groupMode: text('group_mode', { enum: GROUP_MODES }),
  /** The groups it is about. Empty with a mode once the set is gone: then nobody has a group. */
  groupSetId: uuid('group_set_id'),
});

type Columns = Record<'groupMode' | 'groupSetId' | 'courseId' | 'organisationId', AnyPgColumn>;

export const groupChecks = (t: Columns) => [
  // The migration sets only `group_set_id` to null: the course and the organisation stay.
  foreignKey({
    name: 'course_items_group_set',
    columns: [t.groupSetId, t.courseId, t.organisationId],
    foreignColumns: [courseGroupSets.id, courseGroupSets.courseId, courseGroupSets.organisationId],
  }).onDelete('set null'),
  index('course_items_group_set_id')
    .on(t.groupSetId)
    .where(sql`${t.groupSetId} is not null`),
  check('course_items_group_mode_known', sql`${t.groupMode} in ('apart', 'visible')`),
  check(
    'course_items_group_set_has_mode',
    sql`${t.groupSetId} is null or ${t.groupMode} is not null`,
  ),
];
