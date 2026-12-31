import { LessonFile } from '@open-lms/contracts';
import { UploadRefusal } from '../../../../_api/upload-refusal';
import { putFile, type PutEnd } from '../_upload/put-file';
import type { FileRefusal } from './refusals';

export type FileEnd = { ok: true; file: LessonFile } | ({ ok: false } & FileRefusal);

export type SendFile = (
  file: File,
  onSent: (bytes: number) => void,
  signal: AbortSignal,
  key?: string,
) => Promise<FileEnd>;

const TOO_LARGE = 413;
const FORM_FIELDS = new Set(['query.fileName', 'query.key']);
const REPLAY_REASONS = new Set(['upload_in_progress', 'upload_selection_changed']);

function replayRefusal(status: number, code: string, paths?: string[]): string | undefined {
  if (status === 409 && code === 'conflict') {
    return paths?.find((path) => REPLAY_REASONS.has(path));
  }
  if (
    status === 503 &&
    code === 'storage_unavailable' &&
    paths?.includes('upload_selection_changed')
  ) {
    return 'upload_selection_changed';
  }
}

function refusalCode(status: number, code: string, paths?: string[]): string {
  // The API also uses validation_failed when a file stops arriving.
  const isCut = code === 'validation_failed' && !paths?.some((path) => FORM_FIELDS.has(path));
  return replayRefusal(status, code, paths) ?? (isCut ? 'interrupted' : code);
}

function endOf({ good, status, json }: Extract<PutEnd, { kind: 'answered' }>): FileEnd {
  if (good) {
    const stored = LessonFile.safeParse(json);
    return stored.success ? { ok: true, file: stored.data } : { ok: false, code: 'unexpected' };
  }
  const refusal = UploadRefusal.safeParse(json);
  if (refusal.success) {
    const { code, limit, paths } = refusal.data.error;
    return { ok: false, code: refusalCode(status, code, paths), limit };
  }
  return { ok: false, code: status === TOO_LARGE ? 'over_limit' : 'unexpected' };
}

/** Sends a file in one go. The answer comes once the LMS knows what it is and has kept it. */
export const sendFile: SendFile = async (file, onSent, signal, key) => {
  const query = new URLSearchParams({ fileName: file.name, ...(key ? { key } : {}) });
  const url = `/admin-api/lesson-files?${query}`;
  const what = { url, method: 'POST', type: 'application/octet-stream', bytes: file } as const;
  const end = await putFile(what, onSent, signal);
  if (end.kind === 'answered') {
    return endOf(end);
  }
  return { ok: false, code: end.kind === 'lost' ? 'unreachable' : 'file_unreadable' };
};
