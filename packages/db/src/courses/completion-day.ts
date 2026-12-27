import { sql, type SQL } from 'drizzle-orm';
import { enrolments } from '../schema.js';

// The day of a completion that was marked by hand, as `YYYY-MM-DD`, where the person who marks is.

// Clocks are at most 14 hours ahead of UTC: there, today can already be tomorrow's date.
export const isToCome = (day: string): SQL<boolean> =>
  sql<boolean>`${day}::date > ((now() + interval '14 hours') at time zone 'UTC')::date`;

/** An hour that is on the same day from Honolulu to Auckland. */
export const hourOf = (day: SQL): SQL => sql`(${day}::date + time '10:00') at time zone 'UTC'`;

/**
 * What is kept as `completedAt`: that hour, and never one still to come. Shortly after midnight far
 * east that is the date before in UTC, so the day is kept too.
 */
export const atDay = (day: string): SQL => sql`least(${hourOf(sql`${day}`)}, now())`;

/**
 * When a completion counts, for the reports: a mark by hand on the day it is for, and until the
 * hour of that day comes, just now. Null while not completed. It is never before `completedAt`, and
 * at most a day after it. For a read of `enrolments`.
 */
export const completionCountsAt: SQL = sql`case
  when ${enrolments.completedDay} is null then ${enrolments.completedAt}
  else least(${hourOf(sql`${enrolments.completedDay}`)}, now() - interval '1 millisecond') end`;
