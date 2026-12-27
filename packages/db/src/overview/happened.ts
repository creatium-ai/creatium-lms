import { and, gte, lt, sql, type SQL } from 'drizzle-orm';
import { type PgColumn } from 'drizzle-orm/pg-core';
import { completionCountsAt } from '../courses/completion-day.js';
import { enrolments } from '../schema.js';

export interface Period {
  from: Date;
  to: Date;
}

/** Something that happens to an enrolment, and when. */
export interface Event {
  /** The time an index finds it by. */
  column: PgColumn;
  /** The time it counts at, which is up to a day after that one. */
  countsAt: SQL;
}

export const ENROLLED: Event = {
  column: enrolments.createdAt,
  countsAt: sql`${enrolments.createdAt}`,
};
export const COMPLETED: Event = { column: enrolments.completedAt, countsAt: completionCountsAt };

const DAY_MS = 86_400_000;
export const asTime = (at: Date): SQL => sql`${at.toISOString()}::timestamptz`;

/** Whether it happened in the period. */
export const happenedIn = ({ column, countsAt }: Event, { from, to }: Period): SQL | undefined =>
  and(
    gte(column, new Date(from.getTime() - DAY_MS)),
    lt(column, to),
    sql`${countsAt} >= ${asTime(from)}`,
    sql`${countsAt} < ${asTime(to)}`,
  );
