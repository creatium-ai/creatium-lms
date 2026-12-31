import { sql } from 'drizzle-orm';
import { type Database } from '../sign-in.js';
import { change, PAUSED_SINCE, TRIES } from './over.js';
import { GIVE_UP_AFTER_HOURS, GIVE_UP_AT, isKind, NO_WEB_ADDRESS } from './sendable.js';

export interface ServerKinds {
  /** What this server can write. */
  kinds: readonly string[];
  /** What it could write with a web address to link to. */
  needLinks?: readonly string[];
}

/**
 * Marks what waits because this server has no web address for its links. The twelve hours of that
 * are the row's own. The pause of the mail server says nothing of it: emails without a link go out
 * meanwhile. One with all its tries keeps its time, as does one that waits for the mail server too.
 *
 * A server that has the address takes the marks off, and so none runs out while such a server is at
 * work, however long the queue. It leaves them while sending is paused: then nobody sends it either.
 */
export async function noteLinks(
  db: Database,
  { kinds, needLinks = [] }: ServerKinds,
): Promise<void> {
  const waits = sql`q.state = 'waiting' and not q.held`;
  await db.execute(
    change(
      sql`failure = null`,
      sql`${waits} and ${isKind(kinds)} and q.failure = ${NO_WEB_ADDRESS} and ${PAUSED_SINCE} is null`,
    ),
  );
  if (needLinks.length === 0) {
    return;
  }
  const since = sql`coalesce(${PAUSED_SINCE}, now())`;
  await db.execute(
    change(
      sql`failure = ${NO_WEB_ADDRESS}, give_up_at =
        greatest(${GIVE_UP_AT}, ${since} + make_interval(hours => ${GIVE_UP_AFTER_HOURS}))`,
      sql`${waits} and ${isKind(needLinks)} and q.failure is distinct from ${NO_WEB_ADDRESS}
        and q.send_at <= now() and q.tries < ${TRIES}`,
    ),
  );
}
