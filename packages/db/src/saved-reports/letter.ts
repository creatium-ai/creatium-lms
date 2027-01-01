import { sql } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { rowsOf } from '../courses/raw.js';
import { readForEmail, type TakenEmail } from '../mail-queue/index.js';
import { type Database } from '../sign-in.js';
import { findSavedReport } from './read.js';
import { rolesForEmail, type ReaderOf } from './reader.js';
import { REPORT_EMAIL } from './schedule.js';
import { type ReportReader, type SavedReportRow } from './types.js';

interface Recipient {
  to: string;
  name: string | null;
  companyName: string;
  slug: string | null;
  schedules: { id: string; codeRoles: boolean }[];
}

export interface ReportLetter<T> extends Pick<Recipient, 'to' | 'name'> {
  company: { name: string; slug: string | null };
  /** By name. What each says is read for this person. */
  reports: { id: string; name: string; told: T }[];
}

/** What a report says to this reader. Read with the rest, at one moment. */
export type TellReport<T> = (
  tx: Transaction,
  reader: ReportReader,
  report: SavedReportRow,
) => Promise<T>;

/** Who reads by the roles held now, of a schedule that was turned on with these roles or without. */
export type EmailReaderOf = (schedule: { codeRoles: boolean }) => ReaderOf;

/** Only what this email was taken for, and what the person still asks for. */
const recipient = (tx: Transaction, { claim, organisationId, userId }: TakenEmail) =>
  rowsOf<Recipient>(
    tx,
    sql`select u.email as "to", u.display_name as name, o.name as "companyName", o.slug,
        jsonb_agg(distinct jsonb_build_object('id', s.report_id, 'codeRoles', s.code_roles))
          as schedules
      from mail_queue q
      join users u on u.id = q.user_id and u.status <> 'deactivated'
      join organisations o on o.id = q.organisation_id and o.closed_at is null
      join report_schedules s on s.user_id = q.user_id and s.organisation_id = q.organisation_id
        and s.report_id::text = split_part(q.key, ' ', 2)
      where q.claim = ${claim} and q.state = 'sending' and q.kind = ${REPORT_EMAIL}
        and q.organisation_id = ${organisationId} and q.user_id = ${userId}
      group by u.id, o.id`,
  );

async function toldTo<T>(
  tx: Transaction,
  readerFor: (schedule: Recipient['schedules'][number]) => ReportReader | undefined,
  schedules: Recipient['schedules'],
  tell: TellReport<T>,
): Promise<ReportLetter<T>['reports']> {
  const reports: ReportLetter<T>['reports'] = [];
  for (const schedule of schedules) {
    const { id } = schedule;
    const reader = readerFor(schedule);
    const report = reader && (await findSavedReport(tx, reader, id));
    if (report) {
      reports.push({ id, name: report.name, told: await tell(tx, reader, report) });
    }
  }
  return reports.sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * What the email with somebody's reports says, right before it is sent. Their roles, what those let
 * them see and whether they can still open each report are all looked up now. Nothing once they may
 * read no progress, or can open none of them.
 */
export function readReportLetter<T>(
  db: Database,
  taken: TakenEmail,
  readerOf: EmailReaderOf,
  tell: TellReport<T>,
): Promise<ReportLetter<T> | undefined> {
  return readForEmail(db, taken, async (tx) => {
    const [found] = await recipient(tx, taken);
    if (!(found as Recipient | undefined)) {
      return undefined;
    }
    const person = { userId: taken.userId, organisationId: taken.organisationId };
    const roles = await rolesForEmail(tx, person);
    const { to, name, companyName, slug, schedules } = found;
    const readerFor = (schedule: { codeRoles: boolean }) => readerOf(schedule)(person, roles);
    const reports = await toldTo(tx, readerFor, schedules, tell);
    return reports.length > 0
      ? { to, name, company: { name: companyName, slug }, reports }
      : undefined;
  });
}
