import {
  type BackupTurn,
  beginBackup,
  checkBackupRoom,
  CompanyLimitError,
  type CourseContents,
  forgetBackup,
  isSameBackup,
  keepBackup,
  nobodyIn,
} from '@open-lms/db';
import { entriesOf, type Source } from '../course-file/entries.js';
import { takeCourse } from '../course-file/export.js';
import { zipOf } from '../course-file/zip-writer.js';
import { ApiError, reasonOf } from '../errors.js';
import { type Log } from '../http/request-context.js';
import { type MediaStore } from '../storage/media-store.js';
import { notedEntries } from './same-content.js';
import { finishUpload, sendParts } from './write.js';

export interface BackupWork extends Omit<Source, 'gone'> {
  /** Where the files go. */
  media: MediaStore;
  log: Log;
  /** Ends when the server stops. */
  stopping: AbortSignal;
}

export type Made = 'made' | 'too_large' | 'no_room' | 'failed';

/**
 * Writes the file, and keeps it unless the newest one of the course is the same. One that went
 * wrong after all of it was sent is left for the clean-up of the next day: storage or the database
 * may have kept it, and only the answer was lost.
 */
async function writeFile(
  { media, stopping, ...source }: BackupWork,
  turn: BackupTurn,
  contents: CourseContents,
): Promise<void> {
  const { db } = source;
  const started = await beginBackup(db, turn, contents.course.title);
  const key = started.storageKey;
  const upload = { store: media, key, uploadId: await media.start(key), stopping };
  let sent = false;
  try {
    const noted = notedEntries(contents, entriesOf({ ...source, gone: stopping }, contents));
    const byteSize = await sendParts(upload, zipOf(noted.entries));
    const digest = noted.digest();
    if (await isSameBackup(db, turn, digest)) {
      return;
    }
    sent = true;
    await finishUpload(upload, byteSize);
    await keepBackup(db, started, { digest, byteSize });
  } finally {
    if (!sent) {
      await media.abort(key, upload.uploadId);
      await forgetBackup(db, started);
    }
  }
}

function whyNot(err: unknown): Made {
  if (err instanceof CompanyLimitError) {
    return 'no_room';
  }
  return err instanceof ApiError && err.code === 'payload_too_large' ? 'too_large' : 'failed';
}

/** Makes the file of one course, and says what came of it. Throws only when the server stops. */
export async function makeBackup(work: BackupWork, turn: BackupTurn): Promise<Made> {
  const { db, log, stopping } = work;
  const { courseId, organisationId } = turn;
  try {
    // Before reading the files of the course for nothing.
    await checkBackupRoom(db, turn);
    const asked = { actor: nobodyIn(organisationId), courseId, unrecorded: true };
    await writeFile(work, turn, await takeCourse(work, asked));
    return 'made';
  } catch (err) {
    stopping.throwIfAborted();
    const why = whyNot(err);
    log({
      level: why === 'failed' ? 'error' : 'info',
      msg: 'no automatic course file made',
      courseId,
      why,
      error: reasonOf(err),
    });
    return why;
  }
}
