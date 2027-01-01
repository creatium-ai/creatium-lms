import { sql } from 'drizzle-orm';
import { rowsOf } from '../courses/raw.js';
import { nextAt } from '../saved-reports/next-at.js';
import { type Database } from '../sign-in.js';
import { STANDSTILL_HOURS, type EndedRow } from './over.js';

/**
 * Notes that a server looks at the queue now. First it ends what waited in a database that was put
 * back from a backup: it may have been sent since the backup was made, and nobody gets an email
 * twice, or months late. Two things tell such a database:
 * - From a dump: the restore wrote the row, and not the transaction that the row names.
 * - From a copy of the disk, which is the same to the byte: nobody looked for a day. That is also so
 *   when every server stood still for that long, and what could have gone out then is old news.
 *
 * Those that are held end too: they may have been let go and sent since the backup was made.
 *
 * One statement, so that of several servers the first one does it. It must not run inside another
 * transaction with savepoints: those have a number of their own.
 */
export const endRestoredEmails = (db: Database): Promise<EndedRow[]> =>
  rowsOf<EndedRow>(
    db,
    sql`with before as (
        select xmin::text <> written_by as "dump",
          looked_at < now() - make_interval(hours => ${STANDSTILL_HOURS}) as "long"
        from mail_queue_look for update
      ), reminders as (
        -- Those of today may have been sent as well, so the reminders begin again tomorrow.
        -- Use 24 hours so a local clock change cannot move the start of Monday past midnight UTC.
        update due_reminder_settings set looked_at = date_trunc('day', now(), 'UTC') + interval '24 hours'
        from before where before."dump"
      ), reports as (
        update report_schedules s set next_at = ${nextAt(sql`s.every`)}
        from before where before."dump" and s.next_at <= now()
      ), noted as (
        insert into mail_queue_look (looked_at, written_by)
        -- Counts the row first, so that it is read before it is written.
        select now(), pg_current_xact_id()::xid::text from (select count(*) from before) read
        on conflict (id) do update
          set looked_at = excluded.looked_at, written_by = excluded.written_by
      )
      update mail_queue q set state = 'unsure', failure = 'RESTORED', ended_at = now()
      from before
      where q.ended_at is null and q.state = 'waiting' and (before."dump" or before."long")
      returning q.id::text as "id", q.user_id::text as "userId", q.kind, q.state, q.failure`,
  );
