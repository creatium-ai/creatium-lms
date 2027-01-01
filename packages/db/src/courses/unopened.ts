import { sql, type SQL } from 'drizzle-orm';

/**
 * Whether the course's own attempt is there only because lessons were marked as completed by hand:
 * the person never opened one. Its dates are then those of a mark and no start or visit of theirs.
 * `own` names the row of `attempts`. A launch writes the course's row and the lesson's together, so
 * in a course made of modules a row on its own is that of a mark.
 */
export const isUnopened = (own: SQL): SQL<boolean> => sql<boolean>`coalesce(
  ${own}.item_id is null and ${own}.time_spent_seconds = 0 and ${own}.state = '{}'::jsonb
    and not exists (select 1 from attempts a
      where a.enrolment_id = ${own}.enrolment_id and a.item_id is not null)
    and (select c.has_modules from enrolments e join courses c on c.id = e.course_id
      where e.id = ${own}.enrolment_id), false)`;

/** The same for a read of `attempts`. */
export const unopened = isUnopened(sql`attempts`);
