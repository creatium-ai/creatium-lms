import { sql } from 'drizzle-orm';
import { check, integer, jsonb, timestamp, type AnyPgColumn } from 'drizzle-orm/pg-core';
import { type OpensFor } from '../courses/items/for-people.js';
import { type OpensWhen } from '../courses/items/opens-when.js';

/** The longest a lesson can stay closed after someone starts the course. */
export const MAX_OPENS_AFTER_DAYS = 730;

/**
 * When learners can open it: at one moment, so many days after they were enrolled, or always, and
 * after what other lessons, and for whom. Those are named by id and may be gone: then they ask for
 * nothing.
 */
export const openingColumns = () => ({
  opensAt: timestamp('opens_at', { withTimezone: true }),
  opensAfterDays: integer('opens_after_days'),
  opensWhen: jsonb('opens_when').$type<OpensWhen>(),
  opensFor: jsonb('opens_for').$type<OpensFor>(),
});

type OpeningColumn = 'opensAt' | 'opensAfterDays' | 'opensWhen' | 'opensFor';

export const openingChecks = (table: string, t: Record<OpeningColumn, AnyPgColumn>) => [
  check(
    `${table}_opens_after_days_in_range`,
    sql`${t.opensAfterDays} between 0 and ${sql.raw(String(MAX_OPENS_AFTER_DAYS))}`,
  ),
  check(`${table}_opens_one_way`, sql`${t.opensAt} is null or ${t.opensAfterDays} is null`),
  check(
    `${table}_opens_when_lists`,
    sql`${t.opensWhen} is null or coalesce(jsonb_typeof(${t.opensWhen}->'conditions') = 'array', false)`,
  ),
  check(
    `${table}_opens_for_lists`,
    sql`${t.opensFor} is null or coalesce(jsonb_typeof(${t.opensFor}->'conditions') = 'array', false)`,
  ),
];
