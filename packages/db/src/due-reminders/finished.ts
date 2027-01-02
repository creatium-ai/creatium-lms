import { sql, type SQL } from 'drizzle-orm';
import { notDeletedIn } from '../courses/not-deleted.js';
import { dayOf, MONDAY } from './days.js';

const THIS_WEEK = dayOf(MONDAY);
/** The week before this one, from its Monday. */
export const LAST_WEEK = sql`(${THIS_WEEK} - 7)`;

/**
 * Who finished which course last week, each once, with the last day they did. Weeks and not the
 * seven days before sending, so an email that goes out late leaves nobody out and repeats nobody.
 *
 * A mark by hand counts on the day somebody chose, which can be next to the one in UTC. Taken back,
 * it is gone from both tables. Finishing a course again keeps the first time in the enrolment, and
 * is found by its certificate, or by the renewal when none was given: certificates may be off by
 * then. A course taken from the person is left out, as in the list of people.
 */
export const finishedLastWeek = (organisationId: string): SQL => sql`(
  select e.user_id, c.id as course_id, c.title, max(f.day) as day
  from (
    select id, coalesce(completed_day, ${dayOf(sql`completed_at`)}) as day from enrolments
    where organisation_id = ${organisationId}
      and completed_at >= ${MONDAY} - interval '8 days' and completed_at < ${MONDAY} + interval '1 day'
    union
    select enrolment_id, completed_on from course_certificates
    where organisation_id = ${organisationId} and withdrawn_at is null
      and completed_on between ${LAST_WEEK} and ${THIS_WEEK}
    union
    select r.enrolment_id, ${dayOf(sql`r.finished_at`)} from course_renewals r
    where r.organisation_id = ${organisationId}
      and r.finished_at >= ${MONDAY} - interval '7 days' and r.finished_at < ${MONDAY}
      and not exists (select 1 from course_certificates c
        where c.enrolment_id = r.enrolment_id and c.completed_at = r.finished_at)
  ) f
  join enrolments e on e.id = f.id and e.removed_at is null and e.completed_at is not null
  join courses c on c.id = e.course_id and ${notDeletedIn('c')}
  where e.organisation_id = ${organisationId} and f.day >= ${LAST_WEEK} and f.day < ${THIS_WEEK}
  group by e.user_id, c.id)`;
