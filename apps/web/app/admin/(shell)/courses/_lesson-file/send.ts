import { LessonFile } from '@open-lms/contracts';
import { UploadRefusal } from '../../../../_api/upload-refusal';
import { putFile, type PutEnd } from '../_upload/put-file';
import type { FileRefusal } from './refusals';

export type FileEnd = { ok: true; file: LessonFile } | ({ ok: false } & FileRefusal);

export type SendFile = (
  file: File,
  onSent: (bytes: number) => void,
  signal: AbortSignal,
) => Promise<FileEnd>;

const TOO_LARGE = 413;
const NAME = 'query.fileName';

function endOf({ good, status, json }: Extract<PutEnd, { kind: 'answered' }>): FileEnd {
  if (good) {
    const stored = LessonFile.safeParse(json);
    return stored.success ? { ok: true, file: stored.data } : { ok: false, code: 'unexpected' };
  }
  const refusal = UploadRefusal.safeParse(json);
  if (refusal.success) {
    const { code, limit, paths } = refusal.data.error;
    // The API says it of a name it does not take, and also of a file that stopped arriving.
    const isCut = code === 'validation_failed' && !paths?.includes(NAME);
    return { ok: false, code: isCut ? 'interrupted' : code, limit };
  }
  return { ok: false, code: status === TOO_LARGE ? 'over_limit' : 'unexpected' };
}

/** Sends a file in one go. The answer comes once the LMS knows what it is and has kept it. */
export const sendFile: SendFile = async (file, onSent, signal) => {
  const url = `/admin-api/lesson-files?${new URLSearchParams({ fileName: file.name }).toString()}`;
  const what = { url, method: 'POST', type: 'application/octet-stream', bytes: file } as const;
  const end = await putFile(what, onSent, signal);
  if (end.kind === 'answered') {
    return endOf(end);
  }
  return { ok: false, code: end.kind === 'lost' ? 'unreachable' : 'file_unreadable' };
};
