import { PassThrough, Readable } from 'node:stream';
import { type LessonFile } from '@open-lms/contracts';
import { type RawBody } from '../http/raw-body.js';
import { readBytes } from '../http/read-bytes.js';
import { type CloudAccess } from '../modules/connectors/cloud-sign-in.js';
import { withCloudFile, type ArrivingFile } from './cloud-file.js';
import { checkSize, tooLarge, uploadLessonFile, type LessonFileUpload } from './upload.js';

/** Google makes no PDF of more than 10 MB, so more than this is never held. */
const MOST_HELD = 20 * 1024 ** 2;

/** Storage wants to know how long a file is before it starts, so this one is read first. */
async function held(raw: RawBody, maxBytes: number): Promise<RawBody> {
  const limit = Math.min(maxBytes, MOST_HELD);
  const bytes = await readBytes(raw, limit, () => tooLarge(limit));
  return {
    length: bytes.length,
    open: (via = new PassThrough()) => Readable.from([bytes]).pipe(via),
  };
}

/**
 * Copies one file from where a person picked it, with the limits and checks of an upload: its size
 * is held against them before any of it is read, and what it is, is told from its bytes. Undefined
 * when it is not there.
 */
export function copyCloudFile(
  upload: LessonFileUpload,
  access: CloudAccess,
  fileId: string,
  gone: AbortSignal,
): Promise<LessonFile | undefined> {
  const { maxBytes } = upload;
  const take = async ({ name, byteSize, open }: ArrivingFile) => {
    if (byteSize !== null) {
      checkSize(byteSize, maxBytes);
    }
    const raw = await open();
    return uploadLessonFile(upload, name, byteSize === null ? await held(raw, maxBytes) : raw);
  };
  return withCloudFile(access, fileId, gone, take);
}
