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

export const sendCheck = sender('/admin-api/people/import/check', ImportCheckResponse);
export const sendImport = sender('/admin-api/people/import', ImportResponse);
