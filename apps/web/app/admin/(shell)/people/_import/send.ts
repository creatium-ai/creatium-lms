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
}
export type SendEnd<T> = { ok: true; answer: T } | Refused;
export type Send<T> = (bytes: Blob, signal: AbortSignal) => Promise<SendEnd<T>>;

export const refusal = (code: string, problems: string[] = []): Refused => ({
  ok: false,
  code,
  problems,
});

const sender =
  <T>(url: string, shape: z.ZodType<T>): Send<T> =>
  async (bytes, signal) => {
    const end = await putFile({ url, type: IMPORT_MEDIA_TYPE, bytes }, () => undefined, signal);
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
    const { code, paths, limit, refused } = said.data.error;
    return { ...refusal(code, paths), limit, refused };
  };

const UPDATE = 'updateExisting=true';
/** Asks what the file would do. With `update`, also to people who are here already. */
export const sendCheck = (bytes: Blob, signal: AbortSignal, update: boolean) =>
  sender(`/admin-api/people/import/check${update ? `?${UPDATE}` : ''}`, ImportCheckResponse)(
    bytes,
    signal,
  );
/** Sends the file again. With the key of the changes the check showed, those are made too. */
export const sendImport = (bytes: Blob, signal: AbortSignal, changesKey?: string) =>
  sender(
    `/admin-api/people/import${changesKey ? `?${UPDATE}&changes=${changesKey}` : ''}`,
    ImportResponse,
  )(bytes, signal);
