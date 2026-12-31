import { lt, sql, type SQL } from 'drizzle-orm';
import { rowsOf } from '../courses/raw.js';
import { mailQueue } from '../schema.js';
import { type Database } from '../sign-in.js';
import { GIVE_UP_AFTER_HOURS, GIVE_UP_AT, isKind, NO_WEB_ADDRESS, sendable } from './sendable.js';

/** After a longer standstill nothing that waited is sent: it would be old news. */
export const STANDSTILL_HOURS = 24;
/** How long an email that is over is kept, to look up how it went. */
export const KEEP_DAYS = 90;
/** The twelve hours alone are not enough: behind many others an email may be tried only once. */
export const TRIES = 4;

export type EndedRow = Pick<
  typeof mailQueue.$inferSelect,
  'id' | 'userId' | 'kind' | 'state' | 'failure'
>;
type EndedDeliveryRow = EndedRow & Pick<typeof mailQueue.$inferSelect, 'claim'>;

export const PAUSED_SINCE = sql`(select t.paused_since from mail_queue_turn t)`;
const CLOSED_AT = sql`(select o.closed_at from organisations o where o.id = q.organisation_id)`;
const DEACTIVATED_AT = sql`(select u.deactivated_at from users u where u.id = q.user_id)`;
const hoursAgo = (hours: number) => sql`now() - make_interval(hours => ${hours})`;

/**
 * Changes what is not over and is as `which` says. What another server changes now is left to it:
 * two that lock many rows in a different order would stop each other. An array and not a join, for
 * the reason `sendable` gives.
 */
export const change = (values: SQL, which: SQL) =>
  sql`update mail_queue set ${values} where id = any (array(
    select q.id from mail_queue q where q.ended_at is null and ${which} for update skip locked))`;

/**
 * Holds back what may not be sent now, as its course is not published, and lets go what may be sent
 * now. Its hours and tries start then. So a server that takes an email never looks through those
 * that are held.
 */
async function holdBack(db: Database): Promise<void> {
  await db.execute(
    change(
      sql`held = not held, give_up_at = null, tries = 0, refusals = 0, failure = null, last_delivery = null`,
      sql`q.state = 'waiting' and q.held = ${sendable('q')}`,
    ),
  );
}

const finishBatch = (db: Database, values: SQL, which: SQL) =>
  rowsOf<EndedDeliveryRow>(
    db,
    sql`${change(sql`${values}, ended_at = now()`, which)}
      returning id::text as "id", user_id::text as "userId", kind, state, failure,
        coalesce(claim, last_delivery)::text as claim`,
  );

/** Reports each committed batch as it ends, even if a later update fails. */
export async function endOverdueEmails(
  db: Database,
  kinds: readonly string[],
  onEnded?: (batch: readonly EndedDeliveryRow[]) => void,
): Promise<EndedDeliveryRow[]> {
  await holdBack(db);
  const waits = sql`q.state = 'waiting' and ${isKind(kinds)}`;
  // The twelve hours of an email start at its first try, or while nothing can be sent.
  await db.execute(
    change(
      sql`give_up_at = ${GIVE_UP_AT}, failure = coalesce(failure, 'NO_MAIL_SERVER')`,
      sql`${waits} and not q.held and q.give_up_at is null and q.send_at <= now()
      and ${PAUSED_SINCE} is not null`,
    ),
  );
  const end = async (values: SQL, which: SQL) => {
    const ended = await finishBatch(db, values, which);
    onEnded?.(ended);
    return ended;
  };
  return [
    // Its server stopped before it wrote down how it went.
    ...(await end(
      sql`state = 'unsure', failure = 'STOPPED'`,
      sql`q.state = 'sending' and ${isKind(kinds)} and q.send_at < now()`,
    )),
    ...(await end(
      sql`state = 'failed', failure = 'CLOSED'`,
      sql`${waits} and q.held and ${CLOSED_AT} < ${hoursAgo(STANDSTILL_HOURS)}`,
    )),
    // They may be back months later, and it would be old news. What is not held still goes out.
    ...(await end(
      sql`state = 'failed', failure = 'DEACTIVATED'`,
      sql`${waits} and q.held and ${DEACTIVATED_AT} < ${hoursAgo(STANDSTILL_HOURS)}`,
    )),
    ...(await end(
      sql`state = 'failed'`,
      sql`${waits} and not q.held and q.give_up_at < now()
        and (q.tries >= ${TRIES} or q.failure = ${NO_WEB_ADDRESS}
          or ${PAUSED_SINCE} < ${hoursAgo(GIVE_UP_AFTER_HOURS)})`,
    )),
  ];
}

/** Gives how many went. */
export async function removeOldEmails(db: Database): Promise<number> {
  const old = lt(mailQueue.endedAt, sql`now() - make_interval(days => ${KEEP_DAYS})`);
  const gone = await db.delete(mailQueue).where(old).returning({ id: mailQueue.id });
  return gone.length;
}
