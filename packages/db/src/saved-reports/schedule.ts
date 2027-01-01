import { and, eq, ne, sql } from 'drizzle-orm';
import { recordAudit, type Transaction } from '../audit.js';
import { rowsOf } from '../courses/raw.js';
import { reportSchedules } from '../schema.js';
import { type Database } from '../sign-in.js';
import { changingReports, refused, type ReportActor } from './hold.js';
import { nextAt } from './next-at.js';
import { findSavedReport, listSavedReports } from './read.js';
import { type ReaderOf } from './reader.js';
import { type ReportEvery, type ReportOutcome, type ReportReader } from './types.js';

/** The kind of these emails in the mail queue. */
export const REPORT_EMAIL = 'saved_report';

const s = reportSchedules;

interface Wanted {
  id: string;
  /** Null: no emails any more. */
  every: ReportEvery | null;
  /** How many reports one person can get by email. */
  limit: number;
  /** This sign-in gives the roles that need a one-time code. The emails then count them too. */
  codeRoles: boolean;
}

/** The other reports they get by email. One they can open no more sends nothing, so it is left out. */
const countOthers = async (tx: Transaction, reader: ReportReader, id: string): Promise<number> =>
  (await listSavedReports(tx, reader)).filter(
    (report) => report.emailEvery !== null && report.id !== id,
  ).length;

async function write(
  tx: Transaction,
  { organisationId, id: userId }: ReportActor,
  { id: reportId, every, codeRoles }: Wanted,
): Promise<void> {
  if (every === null) {
    const mine = and(eq(s.reportId, reportId), eq(s.userId, userId));
    await tx.delete(s).where(and(mine, eq(s.organisationId, organisationId)));
    return;
  }
  const then = { every, codeRoles, nextAt: nextAt(sql`${every}::text`) };
  await tx
    .insert(s)
    .values({ reportId, userId, organisationId, ...then })
    .onConflictDoUpdate({ target: [s.reportId, s.userId], set: then });
}

const recordEmail = (
  tx: Transaction,
  actor: ReportActor,
  { id, every }: Pick<Wanted, 'id' | 'every'>,
): Promise<void> =>
  recordAudit(tx, actor, {
    action: 'saved_report.email_changed',
    targetId: id,
    details: { every: every ?? 'never' },
  });

/** The same answer in another sign-in: from now on the emails count the roles of that one. */
async function takeOverRoles(
  tx: Transaction,
  actor: ReportActor,
  { id, every, codeRoles }: Wanted,
): Promise<void> {
  const mine = and(
    eq(s.reportId, id),
    eq(s.userId, actor.id),
    eq(s.organisationId, actor.organisationId),
  );
  const moved = await tx
    .update(s)
    .set({ codeRoles })
    .where(and(mine, ne(s.codeRoles, codeRoles)))
    .returning({ id: s.reportId });
  if (every !== null && moved.length > 0) {
    await recordEmail(tx, actor, { id, every });
  }
}

/**
 * Sends a report to the person who asks, from the next Monday or first of the month, or stops it.
 * Only a report they can open. Asking for what is so already changes only
 * whose roles count: those of this sign-in.
 */
export const emailSavedReport = (
  db: Database,
  actor: ReportActor,
  readerOf: ReaderOf,
  wanted: Wanted,
): Promise<ReportOutcome> =>
  changingReports<Extract<ReportOutcome, { ok: true }>>(db, actor, readerOf, async (tx, reader) => {
    const { id, every, limit, codeRoles } = wanted;
    const report = await findSavedReport(tx, reader, id);
    if (!report) {
      return refused('not_found');
    }
    const now = { emailEvery: every, emailCodeRoles: every === null ? null : codeRoles };
    if (report.emailEvery === every) {
      await takeOverRoles(tx, actor, wanted);
      return { ok: true, report: { ...report, ...now } };
    }
    if (every !== null && (await countOthers(tx, reader, id)) >= limit) {
      return refused('too_many_emails');
    }
    await write(tx, actor, wanted);
    await recordEmail(tx, actor, wanted);
    return { ok: true, report: { ...report, ...now } };
  });

// A round of the mail queue is a minute, and sends far fewer.
const AT_ONCE = 500;

/**
 * Adds the reports that are due to the mail queue, and gives how many. Each is moved on in the same
 * statement, so that one is sent once however many servers look, and after a standstill one goes
 * out and not one for each week that passed.
 */
export async function queueReportEmails(db: Database): Promise<number> {
  const [{ count }] = await rowsOf<{ count: number }>(
    db,
    sql`with due as (
        select report_id, user_id, organisation_id from report_schedules
        where next_at <= now() order by next_at limit ${AT_ONCE} for no key update skip locked
      ), moved as (
        update report_schedules s set next_at = ${nextAt(sql`s.every`)}
        from due where due.report_id = s.report_id and due.user_id = s.user_id
      ), added as (
        insert into mail_queue (organisation_id, user_id, kind, key)
        select organisation_id, user_id, ${REPORT_EMAIL}, 'report ' || report_id || ' ' || user_id
          || ' ' || to_char(now() at time zone 'UTC', 'YYYY-MM-DD') from due
        on conflict (organisation_id, key) do nothing returning 1
      )
      select count(*)::int as "count" from added`,
  );
  return count;
}
