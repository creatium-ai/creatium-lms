import { sql } from 'drizzle-orm';
import { check, integer, timestamp, type AnyPgColumn } from 'drizzle-orm/pg-core';

/** The longest a lesson can stay closed after someone starts the course. */
const MAX_OPENS_AFTER_DAYS = 730;

/** When learners can open it: at one moment, so many days after they were enrolled, or always. */
export const openingColumns = () => ({
  opensAt: timestamp('opens_at', { withTimezone: true }),
  opensAfterDays: integer('opens_after_days'),
});

/** Within bounds, and never both ways at once. */
export const openingChecks = (
  table: string,
  t: Record<'opensAt' | 'opensAfterDays', AnyPgColumn>,
) => [
  check(
    `${table}_opens_after_days_in_range`,
    sql`${t.opensAfterDays} between 0 and ${sql.raw(String(MAX_OPENS_AFTER_DAYS))}`,
  ),
  check(`${table}_opens_one_way`, sql`${t.opensAt} is null or ${t.opensAfterDays} is null`),
];
