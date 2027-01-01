import {
  claimLessonFileGarbage,
  CompanyClosedError,
  forgetLessonFiles,
  requireOpenCompany,
  type Database,
} from '@open-lms/db';
import { reasonOf } from '../errors.js';
import { type Log } from '../http/request-context.js';
import { jobSchedule } from '../jobs/track.js';
import { type MediaStore } from '../storage/media-store.js';

const EVERY_MS = 15 * 60 * 1000;

function failedSweep(log: Log, err: unknown, earlierFailures: number) {
  log({ level: 'error', msg: 'lesson file sweep failed', error: reasonOf(err) });
  return { succeeded: 0, failed: earlierFailures + 1 };
}

/**
 * Removes the files no lesson had for a day and the uploads that never ended, from storage first
 * and then our record of them. One storage would not remove keeps its row for the next sweep.
 */
export async function sweepLessonFiles(db: Database, store: MediaStore, log: Log) {
  const removed: string[] = [];
  let failed = 0;
  for (const { id, organisationId, storageKey } of await claimLessonFileGarbage(db)) {
    try {
      // It can close while storage is working on an earlier one.
      await requireOpenCompany(db, organisationId);
      await store.delete(storageKey);
      removed.push(id);
    } catch (err) {
      if (!(err instanceof CompanyClosedError)) {
        failed += 1;
        log({ level: 'error', msg: 'lesson file not removed', fileId: id, error: reasonOf(err) });
      }
    }
  }
  try {
    await forgetLessonFiles(db, removed);
  } catch (err) {
    // A failed batch leaves all rows for retry, including files already gone from storage.
    return failedSweep(log, err, failed);
  }
  if (removed.length > 0) {
    log({ level: 'info', msg: 'unused lesson files removed', files: removed.length });
  }
  return { succeeded: removed.length, failed };
}

/** Sweeps now and then every quarter of an hour. Safe on several API servers at once. */
export function startLessonFileSweep(db: Database, store: MediaStore, log: Log) {
  const work = async () => {
    try {
      return await sweepLessonFiles(db, store, log);
    } catch (err) {
      return failedSweep(log, err, 0);
    }
  };
  return jobSchedule({ db, name: 'lesson-files', log, work, everyMs: EVERY_MS });
}
