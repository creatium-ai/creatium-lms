import { and, eq, inArray, or, sql, type SQL } from 'drizzle-orm';
import {
  attempts,
  courseItems,
  courseModules,
  courses,
  enrolments,
  scormPackages,
  scormAttempts,
} from '../schema.js';
import type { Database } from '../sign-in.js';
import {
  currentPackage,
  orderColumns,
  ownRun,
  type OrderedLesson,
} from '../courses/scorm/order.js';
import { stateOf, waitingIn } from '../courses/items/in-order.js';
import { markedLesson } from '../courses/items/marked.js';
import { isOpen } from '../courses/items/opening.js';
import { isShown, THE_ITEM } from '../courses/items/shown.js';
import { stillOpen } from '../courses/access.js';
import { type Learner, visibleTo } from '../courses/my-course.js';

export const openTo = (learner: Learner): SQL => sql`${visibleTo(learner)} and courses.published
  and ${stillOpen(sql`enrolments`)}`;

/**
 * The lessons a search looks in, and the only place that says which: every lesson they see of
 * every course they can open. A lesson that still waits, or has a date to come, keeps its title and
 * description, which the outline shows anyway, and is given no page: nothing in it is matched or
 * quoted.
 *
 * A course without modules is one lesson without an id. The person finds it by its title in their
 * list already, so only its description is searched.
 *
 * Learners read the page an item names. What an author is still writing for a published course is
 * in a page of its own until it is saved to the item, so it is never found.
 */
export const lessonsSearched = (learner: Learner, blocked: string[] = []): SQL => sql`
  select courses.id as course_id, courses.title as course_title, i.id as item_id, i.kind,
    i.title, i.description,
    case when i.id <> all(${sql.param(blocked)}::uuid[]) and ${isOpen(sql`i`, sql`enrolments`)}
      then i.page_id end as page_id,
    enrolments.created_at as enrolled_at, courses.modules_revision,
    m.position as module_position, i.position as item_position
  from enrolments
  join courses on courses.id = enrolments.course_id
  join course_items i on i.course_id = courses.id and ${isShown()}
  join course_modules m on m.id = i.module_id
  where ${openTo(learner)} and courses.has_modules
  union all
  select courses.id, courses.title, null, courses.kind, null, courses.description, null,
    enrolments.created_at, courses.modules_revision, 0, 0
  from enrolments
  join courses on courses.id = enrolments.course_id
  where ${openTo(learner)} and not courses.has_modules
    and courses.kind is not null`;

function withRules(db: Database, learner: Learner) {
  // An old version, or a lesson removed or hidden, cannot restrict the current course.
  return db
    .select({ id: scormPackages.courseId })
    .from(scormPackages)
    .innerJoin(courseItems, currentPackage)
    .where(
      and(
        eq(scormPackages.organisationId, learner.organisationId),
        isShown(THE_ITEM),
        sql`${scormPackages.lessonOrder}->'rule' is not null`,
      ),
    );
}

// Evaluate each course in display order, including lessons without packages.
export async function lockedPackages(db: Database, learner: Learner) {
  const rows = await db
    .select({
      courseId: courses.id,
      inOrder: courses.inOrder,
      id: courseItems.id,
      title: courseItems.title,
      optional: courseItems.optional,
      completedAt: attempts.completedAt,
      attemptId: attempts.id,
      marked: markedLesson(enrolments.id, courseItems.id),
      ...orderColumns(),
    })
    .from(enrolments)
    .innerJoin(courses, eq(courses.id, enrolments.courseId))
    .innerJoin(courseItems, eq(courseItems.courseId, courses.id))
    .innerJoin(courseModules, eq(courseModules.id, courseItems.moduleId))
    .leftJoin(scormPackages, currentPackage)
    .leftJoin(
      attempts,
      and(eq(attempts.enrolmentId, enrolments.id), eq(attempts.itemId, courseItems.id)),
    )
    .leftJoin(scormAttempts, ownRun)
    .where(
      and(
        openTo(learner),
        or(courses.inOrder, inArray(courses.id, withRules(db, learner))),
        isShown(THE_ITEM),
      ),
    )
    .orderBy(courseModules.position, courseItems.position);
  const grouped = new Map<string, (OrderedLesson & { inOrder: boolean })[]>();
  for (const row of rows) {
    const group = grouped.get(row.courseId) ?? [];
    group.push({ ...row, state: stateOf(row.attemptId ? row : null, row.marked) });
    grouped.set(row.courseId, group);
  }
  return [...grouped.values()].flatMap((group) => [...waitingIn(group, group[0].inOrder).keys()]);
}
