import { sql, type SQL } from 'drizzle-orm';

// A due date ends with a day in UTC, so a reminder is for a day in UTC too.

export const dayOf = (time: SQL): SQL => sql`(${time} at time zone 'UTC')::date`;
export const TODAY = dayOf(sql`now()`);

/** When this week began. */
export const MONDAY = sql`date_trunc('week', now(), 'UTC')`;

const CATCH_UP_DAYS = 7;

/** Check the scheduled day both when adding a reminder and after a hold. */
export const RECENT_REMINDERS = sql`(
  select days from (select -unnest(s.days_before) as days union all select unnest(s.days_after)) every
  where ${dayOf(sql`due.at`)} + days between ${TODAY} - ${CATCH_UP_DAYS}::int and ${TODAY})`;

/** Whether the company wants no reminder of a due day any more, neither today nor later. */
export const remindersOver =
  (organisationId: string) =>
  (day: SQL): SQL =>
    sql`(${dayOf(day)} + (select greatest(0, s.days_after[cardinality(s.days_after)])
      from due_reminder_settings s where s.organisation_id = ${organisationId}) < ${TODAY})`;

/** Moving the time within the same UTC day does not start the reminders over. */
export const keyOf = (enrolment: SQL): SQL =>
  sql`'course_due ' || ${enrolment} || ' ' || to_char(due.at at time zone 'UTC', 'YYYY-MM-DD')
    || ' ' || reminder.days`;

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
