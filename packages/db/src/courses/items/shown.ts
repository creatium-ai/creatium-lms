import { sql, type SQL } from 'drizzle-orm';

/** Lesson `i` of a statement written by hand, and the table itself in a built one. */
const I = sql`i`;
export const THE_ITEM = sql`course_items`;

/**
 * Whether learners see a lesson, and the only place that says so: it was not taken out, and its
 * author hid neither it nor its module. Whatever a learner reads or opens asks this. To an author,
 * and in reports, a hidden lesson is still there.
 */
export const isShown = (item: SQL = I): SQL => sql`(${item}.removed_at is null
  and not ${item}.hidden and not exists (
    select 1 from course_modules hiding where hiding.id = ${item}.module_id and hiding.hidden))`;

/** Whether a course is only done once this lesson is. */
export const isRequired = (item: SQL = I): SQL => sql`(${isShown(item)} and not ${item}.optional)`;

interface Hideable {
  hidden?: boolean;
}

/** The same of modules that are not written yet: what learners would see of them. */
export const shownIn = <Item extends Hideable>(
  modules: readonly (Hideable & { items: readonly Item[] })[],
): Item[] =>
  modules
    .filter((module) => !module.hidden)
    .flatMap(({ items }) => items.filter((item) => !item.hidden));
