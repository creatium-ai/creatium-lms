import {
  backupLeftovers,
  beginBackupRounds,
  CompanyClosedError,
  COURSE_BACKUP_PLACE,
  endBackupTurn,
  forgetBackup,
  requireOpenCompany,
  takeBackupTurn,
} from '@open-lms/db';
import { reasonOf } from '../errors.js';
import { jobSchedule } from '../jobs/track.js';
import { type BackupWork, makeBackup } from './make.js';

const EVERY_MS = 15 * 60 * 1000;
/** The rest of the courses get their turn in the next quarter of an hour. */
const COURSES_A_RUN = 50;
const STRAY_AFTER_MS = 24 * 60 * 60 * 1000;

interface Counts {
  succeeded: number;
  failed: number;
}

async function makeFiles(work: BackupWork): Promise<Counts> {
  const counts = { succeeded: 0, failed: 0 };
  await beginBackupRounds(work.db);
  for (let at = 0; at < COURSES_A_RUN && !work.stopping.aborted; at += 1) {
    const turn = await takeBackupTurn(work.db);
    if (!turn) {
      break;
    }
    const made = await makeBackup(work, turn);
    await endBackupTurn(work.db, turn, made);
    // A course that is too large is for its admin, who sees it. Nobody has to look at the server.
    counts[made === 'failed' ? 'failed' : 'succeeded'] += 1;
  }
  return counts;
}

/** Removes what a newer file replaced and what was never finished, from storage first. */
async function removeOld({ db, media, log }: BackupWork): Promise<Counts> {
  const counts = { succeeded: 0, failed: 0 };
  for (const old of await backupLeftovers(db)) {
    try {
      // It can close while storage is working on an earlier one.
      await requireOpenCompany(db, old.organisationId);
      await media.delete(old.storageKey);
      await forgetBackup(db, old);
      counts.succeeded += 1;
    } catch (err) {
      if (!(err instanceof CompanyClosedError)) {
        counts.failed += 1;
        const fields = { fileId: old.id, error: reasonOf(err) };
        log({ level: 'error', msg: 'old automatic course file not removed', ...fields });
      }
    }
  }
  return counts;
}

/** Parts that a server sent before it stopped in the middle. No file is ever made of them. */
async function dropStrays({ media }: BackupWork, now: number): Promise<Counts> {
  const counts = { succeeded: 0, failed: 0 };
  for (const { key, uploadId, startedAt } of await media.openUploads(`${COURSE_BACKUP_PLACE}/`)) {
    if (now - startedAt.getTime() > STRAY_AFTER_MS) {
      await media.abort(key, uploadId);
      counts.succeeded += 1;
    }
  }
  return counts;
}

/** One round: the files that are due, and then the clean-up. One failing does not keep the next. */
export async function runCourseBackups(work: BackupWork, now = Date.now()): Promise<Counts> {
  const total = { succeeded: 0, failed: 0 };
  for (const step of [removeOld, makeFiles, (w: BackupWork) => dropStrays(w, now)]) {
    try {
      const { succeeded, failed } = await step(work);
      total.succeeded += succeeded;
      total.failed += failed;
    } catch (err) {
      if (work.stopping.aborted) {
        break;
      }
      total.failed += 1;
      work.log({ level: 'error', msg: 'automatic course files failed', error: reasonOf(err) });
    }
  }
  return total;
}

/** Looks now and then every quarter of an hour. Stopping leaves the course it is at for later. */
export function startCourseBackups(work: Omit<BackupWork, 'stopping'>) {
  const stopping = new AbortController();
  const stop = jobSchedule({
    db: work.db,
    name: 'course-backups',
    log: work.log,
    work: () => runCourseBackups({ ...work, stopping: stopping.signal }),
    everyMs: EVERY_MS,
  });
  return () => {
    stopping.abort();
    return stop();
  };
}
