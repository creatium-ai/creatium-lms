import { type LessonFile } from '@open-lms/contracts';
import {
  dropLessonFile,
  finishLessonFile,
  forgetLessonFiles,
  startLessonFile,
  type AuditActor,
  type Database,
  type LessonFileRow,
} from '@open-lms/db';
import { ApiError, reasonOf } from '../errors.js';
import { type RawBody } from '../http/raw-body.js';
import { type Log } from '../http/request-context.js';
import { watchedUpload } from '../http/watched-upload.js';
import { type MediaStore } from '../storage/media-store.js';
import { notStored } from '../storage/storage-errors.js';
import { storedFile } from '../videos/complete.js';
import { toLessonFile } from './shape.js';
import { lessonFileTypeOf } from './type-of.js';

export interface LessonFileUpload {
  db: Database;
  store: MediaStore;
  actor: AuditActor;
  maxBytes: number;
  log: Log;
  /** For tests. */
  maxIdleMs?: number;
}

const unsupported = (): ApiError =>
  new ApiError(
    'unsupported_file',
    'This file cannot be a lesson. Upload a PDF, a Word file (.docx) or a PowerPoint file (.pptx), without macros or a password.',
  );

const tooLarge = (maxBytes: number): ApiError =>
  new ApiError(
    'payload_too_large',
    `The file is larger than the ${Math.floor(maxBytes / 1024 ** 2)} MB allowed`,
  );

/** Only what the sender announced can be held against the limits before any of it is read. */
function announced({ length }: RawBody, maxBytes: number): number {
  if (length === undefined) {
    throw new ApiError('validation_failed', 'The upload has to say its size (Content-Length)');
  }
  if (length === 0) {
    throw unsupported();
  }
  if (length > maxBytes) {
    throw tooLarge(maxBytes);
  }
  return length;
}

/** Passes the body on to storage as it arrives. */
async function storeBody(
  { store, maxBytes, maxIdleMs }: LessonFileUpload,
  { storageKey, byteSize: length }: LessonFileRow,
  body: RawBody,
): Promise<void> {
  const through = watchedUpload({ maxBytes, tooLarge: () => tooLarge(maxBytes), maxIdleMs });
  try {
    const contentType = 'application/octet-stream';
    await store.put(storageKey, body.open(through), { length, contentType });
  } catch (err) {
    // The sender broke off, or storage did: the first is known by what ended the body.
    const ended = [err, through.errored].find((one) => one instanceof ApiError);
    throw ended ?? notStored(err);
  } finally {
    // Its timer must not outlive the upload.
    through.destroy();
  }
}

async function checkAndKeep(
  { db, store, actor }: LessonFileUpload,
  { id, storageKey, byteSize }: LessonFileRow,
): Promise<LessonFileRow> {
  const type = await lessonFileTypeOf(storedFile(store, storageKey, byteSize));
  if (!type) {
    throw unsupported();
  }
  const kept = await finishLessonFile(db, actor, id, type);
  if (!kept) {
    throw new ApiError('conflict', 'The upload took too long, so it was removed. Try again.');
  }
  return kept;
}

/** Leaves nothing behind. What cannot be removed now is found by the sweep, by its row. */
async function undo(
  { db, store, actor, log }: LessonFileUpload,
  { id, storageKey }: LessonFileRow,
  refused: boolean,
): Promise<void> {
  try {
    await dropLessonFile(db, actor, id, { refused });
    // The key ends in a whole id, so no other file's key starts with it.
    await store.deletePrefix(storageKey);
    await forgetLessonFiles(db, [id]);
  } catch (err) {
    log({ level: 'error', msg: 'lesson file left behind', fileId: id, error: reasonOf(err) });
  }
}

/**
 * Takes in a PDF, Word file or slide deck. Its row is written first, with its room held, so
 * whatever reaches storage can be found again. It is a lesson file only once its bytes were read
 * back and are one of the three.
 */
export async function uploadLessonFile(
  upload: LessonFileUpload,
  fileName: string,
  body: RawBody,
): Promise<LessonFile> {
  const { db, actor, log } = upload;
  const byteSize = announced(body, upload.maxBytes);
  const row = await startLessonFile(db, actor, { fileName, byteSize });
  try {
    await storeBody(upload, row, body);
    const kept = await checkAndKeep(upload, row);
    const { contentType } = kept;
    log({ level: 'info', msg: 'lesson file uploaded', fileId: row.id, byteSize, contentType });
    return toLessonFile(kept);
  } catch (err) {
    const refused = err instanceof ApiError && err.code === 'unsupported_file';
    await undo(upload, row, refused);
    if (refused) {
      log({ level: 'info', msg: 'lesson file refused', fileId: row.id, byteSize });
    }
    throw err;
  }
}
