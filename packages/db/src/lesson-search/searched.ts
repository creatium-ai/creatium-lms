import { and, eq, isNull, isNotNull, sql, type SQL } from 'drizzle-orm';
import {
  attempts,
  courseItems,
  courses,
  enrolments,
  scormPackages,
  scormAttempts,
} from '../schema.js';
import type { Database } from '../sign-in.js';
import {
  applyOrders,
  currentPackage,
  orderColumns,
  ownRun,
  type OrderedLesson,
} from '../courses/scorm/order.js';
import { stateOf } from '../courses/items/in-order.js';
import { stillOpen } from '../courses/access.js';
import { type Learner, visibleTo } from '../courses/my-course.js';

const openTo = (learner: Learner): SQL => sql`${visibleTo(learner)} and courses.published
  and ${stillOpen(sql`enrolments`)}`;

/**
 * Whether the lesson waits for another: the rule of `opensAfterIn`, held to the same table of
 * cases. What was started or completed stays open; else no lesson before it may be left to do.
 */
const LOCKED = sql`courses.in_order and a.id is null
  and coalesce(bool_or(a.completed_at is null) over before_it, false)`;

/**
 * The lessons a search looks in, and the only place that says which: every lesson of every course
 * the person can open. A lesson that still waits keeps its title and description, which the outline
 * shows anyway, and is given no page: nothing in it is matched or quoted.
 *
 * A course without modules is one lesson without an id. The person finds it by its title in their
 * list already, so only its description is searched.
 *
 * Learners read the page an item names. What an author is still writing for a published course is
 * in a page of its own until it is saved to the item, so it is never found.
 */
export const lessonsSearched = (learner: Learner, blocked: string[] = []): SQL => sql`
  select courses.id as course_id, courses.title as course_title, i.id as item_id, i.kind,
    i.title, i.description, case when ${LOCKED} or i.id = any(${sql.param(blocked)}::uuid[]) then null else i.page_id end as page_id,
    enrolments.created_at as enrolled_at, m.position as module_position, i.position as item_position
  from enrolments
  join courses on courses.id = enrolments.course_id
  join course_items i on i.course_id = courses.id and i.removed_at is null
  join course_modules m on m.id = i.module_id
  left join attempts a on a.enrolment_id = enrolments.id and a.item_id = i.id
  where ${openTo(learner)} and courses.has_modules
  window before_it as (partition by enrolments.id order by m.position, i.position
    rows between unbounded preceding and 1 preceding)
  union all
  select courses.id, courses.title, null, courses.kind, null, courses.description, null,
    enrolments.created_at, 0, 0
  from enrolments
  join courses on courses.id = enrolments.course_id
  where ${openTo(learner)} and not courses.has_modules
    and courses.kind is not null`;

// Only package lessons can have these rules. Scope the upload map to one course at a time.
export async function lockedPackages(db: Database, learner: Learner) {
  const rows = await db
    .select({
      courseId: courses.id,
      id: courseItems.id,
      title: courseItems.title,
      completedAt: attempts.completedAt,
      attemptId: attempts.id,
      ...orderColumns,
    })
    .from(enrolments)
    .innerJoin(courses, eq(courses.id, enrolments.courseId))
    .innerJoin(courseItems, eq(courseItems.courseId, courses.id))
    .innerJoin(scormPackages, currentPackage)
    .leftJoin(
      attempts,
      and(eq(attempts.enrolmentId, enrolments.id), eq(attempts.itemId, courseItems.id)),
    )
    .leftJoin(scormAttempts, ownRun)
    .where(
      and(openTo(learner), isNull(courseItems.removedAt), isNotNull(scormPackages.lessonOrder)),
    );
  const grouped = new Map<string, OrderedLesson[]>();
  for (const row of rows) {
    const group = grouped.get(row.courseId) ?? [];
    group.push({ ...row, state: stateOf(row.attemptId ? row : null) });
    grouped.set(row.courseId, group);
  }
  return [...grouped.values()].flatMap((group) => [...applyOrders(group, new Map()).keys()]);
}
