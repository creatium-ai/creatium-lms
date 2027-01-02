import { sql } from 'drizzle-orm';
import { type AuditActor, type Transaction } from '../audit.js';
import { changeByHand, isBusy } from '../change-by-hand.js';
import { type Database } from '../sign-in.js';
import { holdReader, type ReaderOf } from './reader.js';
import { type ReportReader, type ReportRefusal, type ReportRefused } from './types.js';

export type ReportActor = AuditActor & { id: string };

export const refused = (reason: ReportRefusal): ReportRefused => ({ ok: false, refused: reason });

/**
 * One change of the saved reports of a company, by somebody who may still read progress. They go
 * one after the other, so that the limits are counted and an older version is noticed.
 */
export async function changingReports<T>(
  db: Database,
  actor: ReportActor,
  readerOf: ReaderOf,
  change: (tx: Transaction, reader: ReportReader) => Promise<T | ReportRefused>,
): Promise<T | ReportRefused> {
  const { organisationId, id: userId } = actor;
  try {
    return await changeByHand(db, async (tx) => {
      const reader = await holdReader(tx, { userId, organisationId }, readerOf);
      if (!reader) {
        return refused('not_allowed');
      }
      await tx.execute(sql`select pg_advisory_xact_lock(
        hashtextextended('saved_reports:' || ${organisationId}::uuid::text, 0))`);
      return change(tx, reader);
    });
  } catch (err) {
    if (isBusy(err)) {
      return refused('busy');
    }
    throw err;
  }
}
