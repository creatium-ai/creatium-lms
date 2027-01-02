import {
  claimVideoGarbage,
  closedVideoOwner,
  CompanyClosedError,
  forgetExpiredGrants,
  forgetVideos,
  knownStorageUploads,
  postponeVideoGarbage,
  requireOpenCompany,
  type Database,
  type VideoGarbage,
} from '@open-lms/db';
import { reasonOf } from '../errors.js';
import { type Log } from '../http/request-context.js';
import { jobSchedule } from '../jobs/track.js';
import { type MediaStore } from '../storage/media-store.js';

const EVERY_MS = 15 * 60 * 1000;
/** Storage and the database hear of an upload seconds apart, so a day is far past any doubt. */
const STRAY_AFTER_MS = 24 * 60 * 60 * 1000;
const PREFIX = 'videos/';

async function removeFile(db: Database, store: MediaStore, garbage: VideoGarbage): Promise<void> {
  // A company can close while storage is working on an earlier file in the same batch.
  if (garbage.storageUploadId) {
    await requireOpenCompany(db, garbage.organisationId);
    await store.abort(garbage.storageKey, garbage.storageUploadId);
  }
  // The key ends in a whole id, so no other file's key starts with it.
  await requireOpenCompany(db, garbage.organisationId);
  await store.deletePrefix(garbage.storageKey);
}

// A file storage would not remove keeps its row, so a later sweep tries again.
async function removeGarbage(
  db: Database,
  store: MediaStore,
  log: Log,
  failed: () => void,
): Promise<number> {
  const removed: string[] = [];
  for (const garbage of await claimVideoGarbage(db)) {
    try {
      await removeFile(db, store, garbage);
      removed.push(garbage.id);
    } catch (err) {
      if (err instanceof CompanyClosedError) {
        continue;
      }
      failed();
      const fields = { videoId: garbage.id, error: reasonOf(err) };
      log({ level: 'error', msg: 'video file not removed', ...fields });
      // The failed row stays marked for deletion even if moving it to the back fails.
      await postponeVideoGarbage(db, garbage.id).catch(() => {
        log({ level: 'error', msg: 'video cleanup not postponed' });
      });
    }
  }
  await forgetVideos(db, removed);
  return removed.length;
}

/** Uploads storage began for a row that never learned of them: the API stopped in between. */
async function dropStrays(
  db: Database,
  store: MediaStore,
  log: Log,
  now: number,
  failed: () => void,
): Promise<number> {
  const old = (await store.openUploads(PREFIX)).filter(
    (upload) => now - upload.startedAt.getTime() > STRAY_AFTER_MS,
  );
  const known = await knownStorageUploads(
    db,
    old.map((upload) => upload.uploadId),
  );
  let removed = 0;
  for (const stray of old) {
    if (known.has(stray.uploadId) || (await closedVideoOwner(db, stray.key))) {
      continue;
    }
    try {
      await store.abort(stray.key, stray.uploadId);
      removed += 1;
    } catch (err) {
      failed();
      const fields = { uploadId: stray.uploadId, error: reasonOf(err) };
      log({ level: 'error', msg: 'video upload not aborted', ...fields });
    }
  }
  return removed;
}

/** Removes files and uploads nobody wants any more, from storage first and then our records. */
export async function sweepVideos(db: Database, store: MediaStore, log: Log, now = Date.now()) {
  let failures = 0;
  const failed = () => {
    failures += 1;
  };
  // One step failing must not keep the others from running, this time and every time.
  const step = async (what: string, run: () => Promise<number>) => {
    try {
      return await run();
    } catch (err) {
      failed();
      log({ level: 'error', msg: 'video sweep failed', step: what, error: reasonOf(err) });
      return 0;
    }
  };
  const files = await step('files', () => removeGarbage(db, store, log, failed));
  const strays = await step('uploads', () => dropStrays(db, store, log, now, failed));
  const grants = await step('addresses', () => forgetExpiredGrants(db));
  if (files + strays > 0) {
    log({ level: 'info', msg: 'unused video files removed', files, strays, grants });
  }
  return { succeeded: files + strays + grants, failed: failures };
}

/** Sweeps now and then every quarter of an hour. Safe on several API servers at once. */
export function startVideoSweep(db: Database, store: MediaStore, log: Log): () => void {
  return jobSchedule({
    db,
    name: 'video-files',
    log,
    everyMs: EVERY_MS,
    work: () => sweepVideos(db, store, log),
  });
}
