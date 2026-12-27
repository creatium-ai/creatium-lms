import { UploadRefusal } from '../../../../_api/upload-refusal';
import type { PutEnd } from '../_upload/put-file';

export interface NotStored {
  ok: false;
  /** One of the API's codes, or `unreachable`, `unexpected`, `over_limit` or `file_unreadable`. */
  code: string;
  problems: string[];
  limit?: number;
}

const TOO_LARGE = 413;

export const notStored = (code: string, problems: string[] = []): NotStored => ({
  ok: false,
  code,
  problems,
});

/** What an answer that is no good says. */
export function refusalOf({ status, json }: Extract<PutEnd, { kind: 'answered' }>): NotStored {
  const refusal = UploadRefusal.safeParse(json);
  if (refusal.success) {
    const { code, paths = [], limit } = refusal.data.error;
    return { ok: false, code, problems: paths, limit };
  }
  // A proxy in front of the LMS has a limit of its own, and answers with a page of its own.
  return notStored(status === TOO_LARGE ? 'over_limit' : 'unexpected');
}

export const noAnswer = ({ kind }: Exclude<PutEnd, { kind: 'answered' }>): NotStored =>
  notStored(kind === 'lost' ? 'unreachable' : 'file_unreadable');
