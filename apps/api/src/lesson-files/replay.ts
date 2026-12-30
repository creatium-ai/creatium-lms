import { createHash } from 'node:crypto';
import { type Readable } from 'node:stream';
import { lessonFilesById, type LessonFileRow } from '@open-lms/db';
import { ApiError } from '../errors.js';
import { type RawBody } from '../http/raw-body.js';
import { watchedUpload } from '../http/watched-upload.js';
import { notStored } from '../storage/storage-errors.js';
import { toLessonFile } from './shape.js';
import { type LessonFileUpload } from './upload.js';

function conflict(pending = false) {
  const path = pending ? 'upload_in_progress' : 'upload_selection_changed';
  const message = pending
    ? 'The upload is still in progress. Wait a moment and try again.'
    : 'Choose the file again to start another upload.';
  return new ApiError('conflict', message, [{ path, message }]);
}

async function digest(stream: Readable) {
  const hash = createHash('sha256');
  for await (const chunk of stream) {
    hash.update(chunk as Buffer);
  }
  return hash.digest('hex');
}

async function storedDigest({ store }: LessonFileUpload, row: LessonFileRow) {
  try {
    const object = await store.get(row.storageKey);
    if (!object) {
      return undefined;
    }
    return await digest(object.body);
  } catch (err) {
    throw notStored(err);
  }
}

/** Only a retry needs a second read. Never trust a name and size as proof of identical content. */
export async function replayLessonFile(
  upload: LessonFileUpload,
  row: LessonFileRow,
  fileName: string,
  body: RawBody,
) {
  const { actor, db, maxIdleMs } = upload;
  if (row.fileName !== fileName || row.byteSize !== body.length) {
    throw conflict();
  }
  if (row.state !== 'ready') {
    throw conflict(row.state === 'storing');
  }
  const ready = async () => (await lessonFilesById(db, actor.organisationId, [row.id])).get(row.id);
  if (!(await ready())) {
    throw conflict();
  }
  const through = watchedUpload({ maxBytes: row.byteSize, tooLarge: conflict, maxIdleMs });
  try {
    const sent = await digest(body.open(through));
    if (sent !== (await storedDigest(upload, row))) {
      throw conflict();
    }
  } finally {
    through.destroy();
  }
  const current = await ready();
  if (!current) {
    throw conflict();
  }
  return toLessonFile(current);
}
