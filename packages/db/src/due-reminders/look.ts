import { sql, type SQL } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { soonestDuesOf } from '../courses/due.js';
import { rowsOf } from '../courses/raw.js';
import { type Database } from '../sign-in.js';
import { dayOf, keyOf, RECENT_REMINDERS, remindedToday, remindersOver } from './days.js';
import { COURSE_DUE } from './settings.js';

const LOOK_EVERY_MINUTES = 60;
// So no statement takes longer in a larger company. Adding a reminder costs more than finding it.
const PEOPLE_PER_INSERT = 1000;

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

/**
 * Whom a reminder may go to now. Somebody who got an email today gets the next one tomorrow: the
 * first look of a day still sees the day before.
 */
async function peopleToRemind(tx: Transaction, organisationId: string): Promise<string[]> {
  const rows = await rowsOf<{ id: string }>(
    tx,
    sql`select u.id::text as "id" from users u
      where u.organisation_id = ${organisationId} and u.status <> 'deactivated'
        and not ${remindedToday(sql`u.id`, COURSE_DUE)}
      order by u.id`,
  );
  return rows.map(({ id }) => id);
}

/**
 * A reminder is for one day. This gives those of the days since the last look, that day included,
 * as a course may have got its due date after it. Of several for one course only the newest.
 */
const NEWEST = sql`(
    select days from ${RECENT_REMINDERS} recent
    where ${dayOf(sql`due.at`)} + days >= ${dayOf(sql`s.looked_at`)}
    order by days desc limit 1)`;

/**
 * The key says what was sent, so each is added once, however often this runs. Sort before inserting
 * so an empty queue is not scanned again as it fills.
 */
const addReminders = (tx: Transaction, organisationId: string, userIds: readonly string[]) =>
  rowsOf<{ count: number }>(
    tx,
    sql`with due as materialized (select * from ${soonestDuesOf(organisationId, userIds, remindersOver(organisationId))} dues),
    added as (insert into mail_queue (organisation_id, user_id, kind, course_id, key)
    select s.organisation_id, due.user_id, ${COURSE_DUE}, due.course_id, ${keyOf(sql`due.id`)}
    from due_reminder_settings s
    cross join due
    cross join lateral ${NEWEST} reminder
    where s.organisation_id = ${organisationId}
    order by due.user_id
    on conflict (organisation_id, key) do nothing returning 1)
    select count(*)::int as "count" from added`,
  );

async function remindAll(tx: Transaction, organisationId: string): Promise<number> {
  const userIds = await peopleToRemind(tx, organisationId);
  let count = 0;
  for (let at = 0; at < userIds.length; at += PEOPLE_PER_INSERT) {
    const some = userIds.slice(at, at + PEOPLE_PER_INSERT);
    const [added] = await addReminders(tx, organisationId, some);
    count += added.count;
  }
  return count;
}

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
    const count = await remindAll(tx, organisationId);
    await tx.execute(sql`update due_reminder_settings set looked_at = now()
      where organisation_id = ${organisationId}`);
    return count;
  });
}
