import { sql, type SQL } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { stillOpen } from '../courses/access.js';
import { dueAtOfEnrolment } from '../courses/due.js';
import { rowsOf, timeText } from '../courses/raw.js';
import { type Database } from '../sign-in.js';
import { dayOf, keyOf, remindedToday, TODAY } from './days.js';
import { COURSE_DUE } from './settings.js';

/** Of days without a look, as when the LMS did not run. A reminder older than this is old news. */
const CATCH_UP_DAYS = 7;

const LOOK_EVERY_MINUTES = 60;

const isTime = (minutes: number): SQL => sql`s.enabled
  and s.looked_at <= now() - make_interval(mins => ${minutes})
  and (select o.closed_at is null from organisations o where o.id = s.organisation_id)`;

/** The companies nobody looked at for an hour, the longest ago first. */
export async function companiesToRemind(db: Database): Promise<string[]> {
  const rows = await rowsOf<{ id: string }>(
    db,
    sql`select s.organisation_id::text as "id" from due_reminder_settings s
      where ${isTime(LOOK_EVERY_MINUTES)} order by s.looked_at, s.organisation_id`,
  );
  return rows.map(({ id }) => id);
}

/** Their courses that are not completed and have a due date. Each due date is worked out once. */
const dueCourses = (organisationId: string): SQL => sql`due as materialized (
    select enrolments.id, enrolments.user_id, enrolments.course_id, ${dueAtOfEnrolment} as at
    from enrolments
    where enrolments.organisation_id = ${organisationId}
      and enrolments.removed_at is null and enrolments.completed_at is null
      and ${stillOpen(sql`enrolments`)}
      and enrolments.course_id in
        (select c.id from courses c where c.organisation_id = ${organisationId} and c.published)
  )`;

/**
 * A reminder is for one day. This gives those of the days since the last look, that day included,
 * as a course may have got its due date after it. Of several for one course only the newest.
 */
const NEWEST = sql`(
    select days from (select -unnest(s.days_before) as days union all select unnest(s.days_after)) every
    where ${dayOf(sql`due.at`)} + days
      between greatest(${dayOf(sql`s.looked_at`)}, ${TODAY} - ${sql.raw(String(CATCH_UP_DAYS))}) and ${TODAY}
    order by days desc limit 1)`;

/**
 * The key says what was sent, so each is added once, however often this runs. Somebody who got an
 * email today gets the next one tomorrow: the first look of a day still sees the day before.
 */
const addReminders = (tx: Transaction, organisationId: string) =>
  rowsOf<{ count: number }>(
    tx,
    sql`with ${dueCourses(organisationId)}, added as (insert into mail_queue (organisation_id, user_id, kind, course_id, key)
    select s.organisation_id, due.user_id, ${COURSE_DUE}, due.course_id,
      ${keyOf(sql`due.id`, timeText(sql`due.at`))} || reminder.days
    from due_reminder_settings s
    cross join due
    cross join lateral ${NEWEST} reminder
    where s.organisation_id = ${organisationId}
      and (select u.status <> 'deactivated' from users u where u.id = due.user_id)
      and not ${remindedToday(sql`due.user_id`, COURSE_DUE)}
    on conflict (organisation_id, key) do nothing returning 1)
    select count(*)::int as "count" from added`,
  );

/**
 * Adds the reminders of one company to the mail queue. Gives how many. Of several servers one does
 * it, once an hour: the others do not wait for it. It locks no enrolment.
 */
export function queueReminders(
  db: Database,
  organisationId: string,
  minutes = LOOK_EVERY_MINUTES,
): Promise<number> {
  return db.transaction(async (tx) => {
    const mine = await rowsOf(
      tx,
      sql`select 1 from due_reminder_settings s where s.organisation_id = ${organisationId}
        and ${isTime(minutes)} for no key update of s skip locked`,
    );
    if (mine.length === 0) {
      return 0;
    }
    const [{ count }] = await addReminders(tx, organisationId);
    await tx.execute(sql`update due_reminder_settings set looked_at = now()
      where organisation_id = ${organisationId}`);
    return count;
  });
}
