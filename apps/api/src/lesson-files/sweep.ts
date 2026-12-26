import {
  claimLessonFileGarbage,
  CompanyClosedError,
  forgetLessonFiles,
  requireOpenCompany,
  type Database,
} from '@open-lms/db';
import { reasonOf } from '../errors.js';
import { type Log } from '../http/request-context.js';
import { type MediaStore } from '../storage/media-store.js';

const EVERY_MS = 15 * 60 * 1000;

/**
 * Removes the files no lesson had for a day and the uploads that never ended, from storage first
 * and then our record of them. One storage would not remove keeps its row for the next sweep.
 */
export async function sweepLessonFiles(db: Database, store: MediaStore, log: Log): Promise<void> {
  const removed: string[] = [];
  for (const { id, organisationId, storageKey } of await claimLessonFileGarbage(db)) {
    try {
      // It can close while storage is working on an earlier one.
      await requireOpenCompany(db, organisationId);
      // The key ends in a whole id, so no other file's key starts with it.
      await store.deletePrefix(storageKey);
      removed.push(id);
    } catch (err) {
      if (!(err instanceof CompanyClosedError)) {
        log({ level: 'error', msg: 'lesson file not removed', fileId: id, error: reasonOf(err) });
      }
    }
  }
  await forgetLessonFiles(db, removed);
  if (removed.length > 0) {
    log({ level: 'info', msg: 'unused lesson files removed', files: removed.length });
  }
}

/** Sweeps now and then every quarter of an hour. Safe on several API servers at once. */
export function startLessonFileSweep(db: Database, store: MediaStore, log: Log): () => void {
  let running = false;
  const sweep = async () => {
    if (running) {
      return;
    }
    running = true;
    try {
      await sweepLessonFiles(db, store, log);
    } catch (err) {
      log({ level: 'error', msg: 'lesson file sweep failed', error: reasonOf(err) });
    } finally {
      running = false;
    }
  };
  void sweep();
  const timer = setInterval(() => void sweep(), EVERY_MS);
  timer.unref();
  return () => clearInterval(timer);
}
