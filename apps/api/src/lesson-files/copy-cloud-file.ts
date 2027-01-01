import { MAX_FILE_NAME, type LessonFile } from '@open-lms/contracts';
import { type CloudAccess } from '../modules/connectors/cloud-sign-in.js';
import { cloudBody } from './cloud-body.js';
import { checkSize, uploadLessonFile, type LessonFileUpload } from './upload.js';

/** The web server waits five minutes for an answer, so this ends before that. */
const COPY_MS = 4 * 60_000;

/** As an uploaded file may be called: a name there can hold a slash, which has no use here. */
const nameHere = (name: string): string =>
  name.replace(/[/\\]/g, '-').slice(0, MAX_FILE_NAME).trim();

/**
 * Copies one file from where a person picked it, with the limits and checks of an upload: its size
 * is held against them before any of it is read, and what it is, is told from its bytes. Undefined
 * when it is not there.
 */
export async function copyCloudFile(
  upload: LessonFileUpload,
  { source, token }: CloudAccess,
  fileId: string,
  gone: AbortSignal,
): Promise<LessonFile | undefined> {
  const done = new AbortController();
  const signal = AbortSignal.any([gone, done.signal, AbortSignal.timeout(COPY_MS)]);
  const file = await source.find(token, fileId, signal);
  if (!file) {
    return undefined;
  }
  checkSize(file.byteSize, upload.maxBytes);
  try {
    const stream = await source.open(token, file.id, signal);
    return await uploadLessonFile(upload, nameHere(file.name), cloudBody(stream, file.byteSize));
  } finally {
    // Refused before it was read, it would otherwise go on arriving.
    done.abort();
  }
}
