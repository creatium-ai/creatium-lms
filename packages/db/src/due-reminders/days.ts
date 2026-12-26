import { sql, type SQL } from 'drizzle-orm';

// A due date ends with a day in UTC, so a reminder is for a day in UTC too.

export const dayOf = (time: SQL): SQL => sql`(${time} at time zone 'UTC')::date`;
export const TODAY = dayOf(sql`now()`);

/** What each key begins with that is about this enrolment and due date. Then the reminder follows. */
export const keyOf = (enrolment: SQL, dueAt: SQL<string>): SQL =>
  sql`'course_due ' || ${enrolment} || ' ' || ${dueAt} || ' '`;

/**
 * Whether the person got such an email today, or may have: it is one a day at most. That one named
 * all of their courses that are due soon or late. What waited while the LMS stood still, or in a
 * backup, was not sent today. Looked up by the person, and never as a join, for the reason
 * `sendable` gives.
 */
export const remindedToday = (userId: SQL, kind: string): SQL =>
  sql`coalesce((select true from mail_queue m where m.user_id = ${userId} and m.kind = ${kind}
    and m.state in ('sent', 'unsure') and m.failure is distinct from 'RESTORED'
    and ${dayOf(sql`m.ended_at`)} = ${TODAY} limit 1), false)`;
