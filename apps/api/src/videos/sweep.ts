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
async function removeGarbage(db: Database, store: MediaStore, log: Log): Promise<number> {
  const removed: string[] = [];
  for (const garbage of await claimVideoGarbage(db)) {
    try {
      await removeFile(db, store, garbage);
      removed.push(garbage.id);
    } catch (err) {
      if (err instanceof CompanyClosedError) {
        continue;
      }
      const fields = { videoId: garbage.id, error: reasonOf(err) };
      log({ level: 'error', msg: 'video file not removed', ...fields });
      await postponeVideoGarbage(db, garbage.id);
    }
  }
  await forgetVideos(db, removed);
  return removed.length;
}

/** Uploads storage began for a row that never learned of them: the API stopped in between. */
async function dropStrays(db: Database, store: MediaStore, log: Log, now: number): Promise<number> {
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
      const fields = { uploadId: stray.uploadId, error: reasonOf(err) };
      log({ level: 'error', msg: 'video upload not aborted', ...fields });
    }
  }
  return removed;
}

/** Removes files and uploads nobody wants any more, from storage first and then our records. */
export async function sweepVideos(
  db: Database,
  store: MediaStore,
  log: Log,
  now = Date.now(),
): Promise<void> {
  // One step failing must not keep the others from running, this time and every time.
  const step = async (what: string, run: () => Promise<number>) => {
    try {
      return await run();
    } catch (err) {
      log({ level: 'error', msg: 'video sweep failed', step: what, error: reasonOf(err) });
      return 0;
    }
  };
  const files = await step('files', () => removeGarbage(db, store, log));
  const strays = await step('uploads', () => dropStrays(db, store, log, now));
  const grants = await step('addresses', () => forgetExpiredGrants(db));
  if (files + strays > 0) {
    log({ level: 'info', msg: 'unused video files removed', files, strays, grants });
  }
}

/** Sweeps now and then every quarter of an hour. Safe on several API servers at once. */
export function startVideoSweep(db: Database, store: MediaStore, log: Log): () => void {
  let running = false;
  const sweep = async () => {
    if (running) {
      return;
    }
    running = true;
    await sweepVideos(db, store, log);
    running = false;
  };
  void sweep();
  const timer = setInterval(() => void sweep(), EVERY_MS);
  timer.unref();
  return () => clearInterval(timer);
}
