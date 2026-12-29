import { sql, type SQL } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { rowsOf } from '../courses/raw.js';
import { type Database } from '../sign-in.js';

/** The minutes to wait after so many tries, of one email or of all of them. Never nothing. */
export const waitAfter = (tries: SQL) =>
  sql`(case when ${tries} <= 1 then 1 when ${tries} = 2 then 5 when ${tries} = 3 then 15 else 60 end)`;

const NOT_PAUSED = sql`coalesce(paused_until <= now(), true)`;

/** Whose turn it was last, and whether sending is paused. Locked, so servers take turns. */
export async function lockTurn(tx: Transaction): Promise<{ after: string; paused: boolean }> {
  const [turn] = await rowsOf<{ after: string; paused: boolean }>(
    tx,
    sql`insert into mail_queue_turn (id) values (1) on conflict (id) do update set id = excluded.id
      returning after_organisation_id::text as "after", not ${NOT_PAUSED} as "paused"`,
  );
  return turn;
}

/**
 * The mail server cannot be used, or does not answer. Gives the minutes when a pause begins. What
 * other servers still had on its way then does not make it longer.
 */
export async function pauseAll(tx: Transaction): Promise<number | undefined> {
  const [begun] = await rowsOf<{ minutes: number }>(
    tx,
    sql`update mail_queue_turn set pauses = pauses + 1, paused_since = coalesce(paused_since, now()),
        paused_until = now() + make_interval(mins => ${waitAfter(sql`pauses + 1`)})
      where ${NOT_PAUSED} returning ${waitAfter(sql`pauses`)} as "minutes"`,
  );
  return begun?.minutes;
}

/** An email went out. */
export async function endPause(tx: Transaction): Promise<void> {
  await tx.execute(sql`update mail_queue_turn set pauses = 0, paused_since = null,
    paused_until = null where paused_since is not null`);
}

/** From here on the emails that wait count their hours, although none is tried. */
export async function noteNoMailServer(db: Database): Promise<void> {
  await db.execute(sql`insert into mail_queue_turn (id, paused_since) values (1, now())
    on conflict (id) do update set paused_since = excluded.paused_since
    where mail_queue_turn.paused_since is null`);
}
