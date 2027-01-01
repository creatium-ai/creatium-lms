import { sql, type SQL } from 'drizzle-orm';

/**
 * Whether the course's own attempt is there only because lessons were marked as completed by hand:
 * the person never opened one. Its dates are then those of a mark and no start or visit of theirs.
 * `own` names the row of `attempts`, and is no name used in here. A launch writes the course's row and the lesson's together, so
 * in a course made of modules a row on its own is that of a mark. A renewal of the certificate begins
 * a new round: only the lessons of the same one count, and each round has its own million of numbers.
 */
export const isUnopened = (own: SQL): SQL<boolean> => sql<boolean>`coalesce(
  ${own}.item_id is null and ${own}.past_item_id is null and ${own}.time_spent_seconds = 0 and ${own}.state = '{}'::jsonb
    and not exists (select 1 from attempts begun
      where begun.enrolment_id = ${own}.enrolment_id
        and coalesce(begun.item_id, begun.past_item_id) is not null
        and begun.number / 1000000 = ${own}.number / 1000000)
    and (select c.has_modules from enrolments e join courses c on c.id = e.course_id
      where e.id = ${own}.enrolment_id), false)`;

/** The same for a read of `attempts`. */
export const unopened = isUnopened(sql`attempts`);
