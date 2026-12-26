import { sql, type SQL } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { stillOpen } from '../courses/access.js';
import { dueAtOfEnrolment } from '../courses/due.js';
import { rowsOf } from '../courses/raw.js';
import { type Database } from '../sign-in.js';
import { dayOf, keyOf, RECENT_REMINDERS, remindedToday } from './days.js';
import { COURSE_DUE } from './settings.js';
import { dropPastWeeks, FIRST_LOOK, managerReminders } from './weekly.js';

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
    join users u on u.id = enrolments.user_id and u.status <> 'deactivated'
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
    select days from ${RECENT_REMINDERS} recent
    where ${dayOf(sql`due.at`)} + days >= ${dayOf(sql`s.looked_at`)}
    order by days desc limit 1)`;

/**
 * The key says what was sent, so each is added once, however often this runs. Somebody who got an
 * email today gets the next one tomorrow: the first look of a day still sees the day before.
 * Sort before inserting so an empty queue is not scanned again as it fills.
 */
const addReminders = (tx: Transaction, organisationId: string, weekly: boolean) =>
  rowsOf<{ count: number }>(
    tx,
    sql`with ${dueCourses(organisationId)}, added as (insert into mail_queue (organisation_id, user_id, kind, course_id, key)
    select s.organisation_id, due.user_id, ${COURSE_DUE}, due.course_id, ${keyOf(sql`due.id`)}
    from due_reminder_settings s
    cross join due
    cross join lateral ${NEWEST} reminder
    where s.organisation_id = ${organisationId}
      and not ${remindedToday(sql`due.user_id`, COURSE_DUE)}
    ${weekly ? sql`union all ${managerReminders(organisationId)}` : sql.empty()}
    order by user_id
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
    const [mine] = await rowsOf<{ weekly: boolean }>(
      tx,
      sql`select ${FIRST_LOOK} as weekly from due_reminder_settings s where s.organisation_id = ${organisationId}
        and ${isTime(minutes)} for no key update of s skip locked`,
    );
    if (!mine) {
      return 0;
    }
    if (mine.weekly) {
      await dropPastWeeks(tx, organisationId);
    }
    const [{ count }] = await addReminders(tx, organisationId, mine.weekly);
    await tx.execute(sql`update due_reminder_settings set looked_at = now()
      where organisation_id = ${organisationId}`);
    return count;
  });
}
