import { IMPORT_MEDIA_TYPE, ImportCheckResponse, ImportResponse } from '@open-lms/contracts';
import type { z } from 'zod';
import { UploadRefusal } from '../../../../_api/upload-refusal';
import { putFile } from '../../courses/_upload/put-file';

export interface Refused {
  ok: false;
  /** One of the API's codes, or `unreachable`, `unexpected` or `file_unreadable`. */
  code: string;
  limit?: number;
  refused?: number;
  problems: string[];
  /** The line of the file that a problem is on, when it is known. */
  line?: number;
  /** The column of it, in the same way. */
  column?: number;
}
export type SendEnd<T> = { ok: true; answer: T } | Refused;
export type Send<T> = (bytes: Blob, signal: AbortSignal) => Promise<SendEnd<T>>;

export const refusal = (code: string, problems: string[] = []): Refused => ({
  ok: false,
  code,
  problems,
});

// Another try with the same file cannot end differently for these.
export const FOR_GOOD = new Set(['validation_failed', 'payload_too_large', 'file_unreadable']);
// The import may have gone through all the same: only its answer is missing.
export const NO_ANSWER = new Set(['unreachable', 'unexpected']);

/** The file as it is now, so that what is sent later is what was looked at. */
export async function bytesOf(file: File): Promise<Blob | null> {
  try {
    return new Blob([await file.arrayBuffer()]);
  } catch {
    return null;
  }
}

/** Sends a file to one of the web's own routes, and reads the answer or why there is none. */
export const sender =
  <T>(url: string, shape: z.ZodType<T>, type: string = IMPORT_MEDIA_TYPE): Send<T> =>
  async (bytes, signal) => {
    const end = await putFile({ url, type, bytes }, () => undefined, signal);
    if (end.kind !== 'answered') {
      return refusal(end.kind === 'lost' ? 'unreachable' : 'file_unreadable');
    }
    if (end.good) {
      const answer = shape.safeParse(end.json);
      return answer.success ? { ok: true, answer: answer.data } : refusal('unexpected');
    }
    const said = UploadRefusal.safeParse(end.json);
    if (!said.success) {
      return refusal('unexpected');
    }
    const { code, paths, line, column, limit, refused } = said.data.error;
    return { ...refusal(code, paths), line, column, limit, refused };
  };

const UPDATE = 'updateExisting=true';
type Keys = Pick<ImportCheckResponse, 'changesKey' | 'columnsKey'>;
/** Asks what the file would do. With `update`, also to people who are here already. */
export const sendCheck = (bytes: Blob, signal: AbortSignal, update: boolean) =>
  sender(`/admin-api/people/import/check${update ? `?${UPDATE}` : ''}`, ImportCheckResponse)(
    bytes,
    signal,
  );
/** Sends the file again. With the key of the changes the check showed, those are made too. */
export const sendImport = (bytes: Blob, signal: AbortSignal, { changesKey, columnsKey }: Keys) => {
  const asked = [
    ...(changesKey ? [UPDATE, `changes=${changesKey}`] : []),
    ...(columnsKey ? [`columns=${columnsKey}`] : []),
  ];
  const query = asked.length > 0 ? `?${asked.join('&')}` : '';
  return sender(`/admin-api/people/import${query}`, ImportResponse)(bytes, signal);
};
