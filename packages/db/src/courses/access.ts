import { sql, type SQL } from 'drizzle-orm';
import { timeText } from './raw.js';

/**
 * Whether an enrolment's access has not ended: the one condition of every way into a course. It
 * goes by the database's `now()`, the start of the transaction, so a write that began in time
 * lands in time. `enrolment` is the name the query gives `enrolments`.
 */
export const stillOpen = (enrolment: SQL = sql`e`): SQL =>
  sql`(${enrolment}.ends_at is null or ${enrolment}.ends_at > now())`;

/** When a person's access ends, and whether it has. */
export interface CourseAccess {
  endsAt?: Date;
  ended?: true;
}

/** As the database answers it. Null without an end. */
export type AccessJson = { endsAt: string; ended: boolean } | null;

export const accessOf = (enrolment: SQL): SQL<AccessJson> => sql<AccessJson>`
  case when ${enrolment}.ends_at is not null then jsonb_build_object(
    'endsAt', ${timeText(sql`${enrolment}.ends_at`)}, 'ended', not ${stillOpen(enrolment)}) end`;

export const toAccess = (access: AccessJson | undefined): CourseAccess =>
  access
    ? { endsAt: new Date(access.endsAt), ...(access.ended ? { ended: true as const } : {}) }
    : {};
