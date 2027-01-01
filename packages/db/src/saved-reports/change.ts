import { and, eq } from 'drizzle-orm';
import { recordAudit, type Transaction } from '../audit.js';
import { REPORT_PARTS, type SavedReportPart } from '../audit-saved-reports.js';
import { inSmallLetters, sameId } from '../same-id.js';
import { savedReports } from '../schema.js';
import { type Database } from '../sign-in.js';
import { changingReports, refused, type ReportActor } from './hold.js';
import { findSavedReport } from './read.js';
import { type ReaderOf } from './reader.js';
import {
  type ReportOutcome,
  type ReportReader,
  type ReportRefusal,
  type ReportRefused,
  type ReportSettings,
  type SavedReportRow,
} from './types.js';

export interface ReportLimits {
  /** Reports of one person. */
  reports: number;
  /** Shared reports of the company. */
  shared: number;
}

const partsChanged = (before: ReportSettings, after: ReportSettings): SavedReportPart[] =>
  REPORT_PARTS.filter((part) => JSON.stringify(before[part]) !== JSON.stringify(after[part]));

/**
 * Its team, group or course is gone, or the reader may not see it. Nobody is in the report then,
 * and it cannot be saved like this.
 */
export const choiceMissing = ({ unitId, groupId, courseId, ...names }: SavedReportRow): boolean =>
  (unitId !== null && names.unitName === null) ||
  (groupId !== null && names.groupName === null) ||
  (courseId !== null && names.courseTitle === null);

/** What was written, as its owner sees it. A refusal takes the whole change back. */
class Refusal extends Error {
  constructor(readonly reason: ReportRefusal) {
    super(`saved report: ${reason}`);
  }
}

async function kept(tx: Transaction, reader: ReportReader, id: string): Promise<ReportOutcome> {
  const report = await findSavedReport(tx, reader, id);
  if (!report) {
    throw new Refusal('not_found');
  }
  if (choiceMissing(report)) {
    throw new Refusal('no_such_choice');
  }
  return { ok: true, report };
}

async function orRefused<T>(change: Promise<T | ReportRefused>): Promise<T | ReportRefused> {
  try {
    return await change;
  } catch (err) {
    if (err instanceof Refusal) {
      return refused(err.reason);
    }
    throw err;
  }
}

/** Whether the company has as many shared reports as it can have. */
const sharedFull = async (tx: Transaction, organisationId: string, { shared }: ReportLimits) =>
  (await tx.$count(
    savedReports,
    and(eq(savedReports.organisationId, organisationId), savedReports.shared),
  )) >= shared;

const settingsOf = ({
  name,
  status,
  unitId,
  groupId,
  courseId,
  fields,
  shared,
}: ReportSettings) => ({
  ...{ name, status, unitId, groupId, courseId },
  ...{ fields: [...fields], shared },
});

/** Makes a report. With the same `key`, asking again answers with the one already made. */
export const createSavedReport = (
  db: Database,
  actor: ReportActor,
  readerOf: ReaderOf,
  { key, limits, ...given }: ReportSettings & { key: string; limits: ReportLimits },
): Promise<ReportOutcome> =>
  orRefused(
    changingReports(db, actor, readerOf, async (tx, reader) => {
      const { organisationId, id: ownerId } = actor;
      const id = sameId('saved-report', organisationId, ownerId, inSmallLetters(key));
      const made = await findSavedReport(tx, reader, id);
      if (made) {
        const isSame = made.revision > 0 || partsChanged(made, given).length === 0;
        return isSame ? { ok: true, report: made } : refused('made_otherwise');
      }
      if ((await tx.$count(savedReports, eq(savedReports.ownerId, ownerId))) >= limits.reports) {
        return refused('too_many');
      }
      if (given.shared && (await sharedFull(tx, organisationId, limits))) {
        return refused('too_many_shared');
      }
      await tx.insert(savedReports).values({ id, organisationId, ownerId, ...settingsOf(given) });
      await recordAudit(tx, actor, { action: 'saved_report.created', targetId: id, details: {} });
      return kept(tx, reader, id);
    }),
  );

/** Changes a report as its owner saw it. Asking for what is there already is no change. */
export const changeSavedReport = (
  db: Database,
  actor: ReportActor,
  readerOf: ReaderOf,
  asked: ReportSettings & { id: string; revision: number; limits: ReportLimits },
): Promise<ReportOutcome> =>
  orRefused(
    changingReports(db, actor, readerOf, async (tx, reader) => {
      const { id, revision, limits } = asked;
      const before = await findSavedReport(tx, reader, id);
      if (!before?.mine) {
        return refused(before ? 'not_yours' : 'not_found');
      }
      if (before.revision !== revision) {
        return refused('changed');
      }
      const changed = partsChanged(before, asked);
      if (changed.length === 0) {
        return { ok: true, report: before };
      }
      const starts = asked.shared && !before.shared;
      if (starts && (await sharedFull(tx, actor.organisationId, limits))) {
        return refused('too_many_shared');
      }
      await tx
        .update(savedReports)
        .set({ ...settingsOf(asked), revision: revision + 1 })
        .where(and(eq(savedReports.id, id), eq(savedReports.organisationId, actor.organisationId)));
      const details = { changed };
      await recordAudit(tx, actor, { action: 'saved_report.changed', targetId: id, details });
      return kept(tx, reader, id);
    }),
  );

/** Deletes a report as its sender saw it: their own, or a shared one for who manages the company. */
export const deleteSavedReport = (
  db: Database,
  actor: ReportActor,
  readerOf: ReaderOf,
  { id, revision }: { id: string; revision: number },
): Promise<{ ok: true } | ReportRefused> =>
  changingReports<{ ok: true }>(db, actor, readerOf, async (tx, reader) => {
    const report = await findSavedReport(tx, reader, id);
    if (!report) {
      return refused('not_found');
    }
    if (!report.canDelete) {
      return refused('not_yours');
    }
    if (report.revision !== revision) {
      return refused('changed');
    }
    await tx
      .delete(savedReports)
      .where(and(eq(savedReports.id, id), eq(savedReports.organisationId, actor.organisationId)));
    await recordAudit(tx, actor, { action: 'saved_report.deleted', targetId: id, details: {} });
    return { ok: true };
  });
