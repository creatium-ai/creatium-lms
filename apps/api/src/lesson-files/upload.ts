import { type LessonFile } from '@open-lms/contracts';
import {
  claimLessonUpload,
  dropLessonFile,
  finishLessonFile,
  forgetLessonFiles,
  startLessonFile,
  type AuditActor,
  type Database,
  type LessonFileRow,
  type WhyDropped,
} from '@open-lms/db';
import { ApiError, reasonOf } from '../errors.js';
import { type RawBody } from '../http/raw-body.js';
import { type Log } from '../http/request-context.js';
import { watchedUpload } from '../http/watched-upload.js';
import { type MediaStore } from '../storage/media-store.js';
import { storedFile } from '../storage/read-range.js';
import { notStored } from '../storage/storage-errors.js';
import { replayLessonFile } from './replay.js';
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

export const unsupportedFile = (): ApiError =>
  new ApiError(
    'unsupported_file',
    'This file cannot be a lesson. Upload a PDF, a Word file (.docx) or a PowerPoint file (.pptx), without macros or a password.',
  );

export const tooLarge = (maxBytes: number): ApiError =>
  new ApiError(
    'payload_too_large',
    `The file is larger than the ${Math.floor(maxBytes / 1024 ** 2)} MB allowed`,
  );

/** Refuses a size that no lesson file can have. */
export function checkSize(length: number, maxBytes: number): void {
  if (length === 0) {
    throw unsupportedFile();
  }
  if (length > maxBytes) {
    throw tooLarge(maxBytes);
  }
}

/** Only what the sender announced can be held against the limits before any of it is read. */
function announced({ length }: RawBody, maxBytes: number): number {
  if (length === undefined) {
    throw new ApiError('validation_failed', 'The upload has to say its size (Content-Length)');
  }
  checkSize(length, maxBytes);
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
  { db, store, actor, log }: LessonFileUpload,
  { id, storageKey, byteSize }: LessonFileRow,
): Promise<LessonFileRow> {
  const type = await lessonFileTypeOf(storedFile(store, storageKey, byteSize));
  if (!type) {
    throw unsupportedFile();
  }
  const kept = await finishLessonFile(db, actor, id, type);
  if (!kept) {
    // Its row is taken or gone, with nobody else to come for what was stored since.
    await store.delete(storageKey).catch((err: unknown) => {
      log({ level: 'error', msg: 'lesson file left behind', fileId: id, error: reasonOf(err) });
    });
    throw new ApiError('conflict', 'The upload took too long, so it was removed. Try again.');
  }
  return kept;
}

/** Leaves nothing behind. What cannot be removed now is found by the sweep, by its row. */
async function undo(
  { db, store, actor, log }: LessonFileUpload,
  { id, storageKey }: LessonFileRow,
  why: WhyDropped,
): Promise<boolean> {
  let dropped = false;
  try {
    // Nothing dropped: it was kept after all and only the answer was lost, or the sweep has it.
    dropped = await dropLessonFile(db, actor, id, why);
    if (!dropped) {
      return false;
    }
    await store.delete(storageKey);
    if (!why.mayAppear) {
      await forgetLessonFiles(db, [id]);
    }
  } catch (err) {
    log({ level: 'error', msg: 'lesson file left behind', fileId: id, error: reasonOf(err) });
  }
  return dropped;
}

function endedAttempt(failure: ApiError): ApiError {
  return new ApiError(
    'storage_unavailable',
    failure.message,
    [
      {
        path: 'upload_selection_changed',
        message: 'Choose the file again to start another upload.',
      },
    ],
    { cause: failure.cause },
  );
}

async function storeOrUndo(
  upload: LessonFileUpload,
  row: LessonFileRow,
  body: RawBody,
): Promise<LessonFileRow> {
  let stored = false;
  try {
    await storeBody(upload, row, body);
    stored = true;
    return await checkAndKeep(upload, row);
  } catch (err) {
    const failure = err instanceof ApiError ? err : undefined;
    const refused = failure?.code === 'unsupported_file';
    // Storage can have every byte and still be at it when the connection to it fails.
    const mayAppear = !stored && failure?.code === 'storage_unavailable';
    const dropped = await undo(upload, row, { refused, mayAppear });
    if (refused) {
      const { id: fileId, byteSize } = row;
      upload.log({ level: 'info', msg: 'lesson file refused', fileId, byteSize });
    }
    const endedKey = dropped && row.uploadAttemptId !== null;
    if (mayAppear && endedKey) {
      throw endedAttempt(failure);
    }
    throw err;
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
  key?: string,
): Promise<LessonFile> {
  const { db, actor, log } = upload;
  const byteSize = announced(body, upload.maxBytes);
  const input = { fileName, byteSize };
  const { row, replay } = key
    ? await claimLessonUpload(db, actor, input, key)
    : { row: await startLessonFile(db, actor, input), replay: false };
  if (replay) {
    return replayLessonFile(upload, row, fileName, body);
  }
  const kept = await storeOrUndo(upload, row, body);
  const { contentType } = kept;
  log({ level: 'info', msg: 'lesson file uploaded', fileId: row.id, byteSize, contentType });
  return toLessonFile(kept);
}
