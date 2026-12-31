import { type SQL, sql } from 'drizzle-orm';

// In hours: a day is 23 or 25 of them when the clocks change where the database is.
const DAY_HOURS = 24;
const HOUR_MS = 60 * 60 * 1000;

/** What went before this moment has been kept for that many days. */
export const daysAgo = (days: number): SQL =>
  sql`now() - make_interval(hours => ${days * DAY_HOURS})`;

/** Until when something is kept that went at this moment. */
export const keptUntil = (went: Date, days: number): Date =>
  new Date(went.getTime() + days * DAY_HOURS * HOUR_MS);
