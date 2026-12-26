import { sql, type SQL } from 'drizzle-orm';
import { stillOpen } from '../courses/access.js';
import { type Learner, visibleTo } from '../courses/my-course.js';

const openTo = (learner: Learner): SQL => sql`${visibleTo(learner)} and courses.published
  and ${stillOpen(sql`enrolments`)}`;

/**
 * The lessons a search looks in, and the only place that says which. For now: every lesson of every
 * course the person can open. A lesson that is not open to them yet belongs left out here.
 *
 * A course without modules is one lesson without an id. The person finds it by its title in their
 * list already, so only its description is searched.
 *
 * Learners read the page an item names. What an author is still writing for a published course is
 * in a page of its own until it is saved to the item, so it is never found.
 */
export const lessonsSearched = (learner: Learner): SQL => sql`
  select courses.id as course_id, courses.title as course_title, i.id as item_id, i.kind,
    i.title, i.description, i.page_id, enrolments.created_at as enrolled_at,
    m.position as module_position, i.position as item_position
  from enrolments
  join courses on courses.id = enrolments.course_id
  join course_items i on i.course_id = courses.id and i.removed_at is null
  join course_modules m on m.id = i.module_id
  where ${openTo(learner)} and courses.has_modules
  union all
  select courses.id, courses.title, null, courses.kind, null, courses.description, null,
    enrolments.created_at, 0, 0
  from enrolments
  join courses on courses.id = enrolments.course_id
  where ${openTo(learner)} and not courses.has_modules
    and courses.kind is not null`;
