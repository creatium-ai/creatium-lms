import {
  IMPORT_CHANGED_SINCE,
  type SpreadsheetImportResponse,
  type SpreadsheetQuery,
} from '@open-lms/contracts';
import { pause } from '../../people/_import/find-out';
import { NO_ANSWER, type Refused, type SendEnd } from '../../people/_import/send';
import { sendImport } from './send';

const FIRST_MS = 5_000;
const EVERY_MS = 10_000;
const UNTIL_MS = 3 * 60_000;

/** Whether the first import may still be running, or be saved without this page knowing. */
const mayBeSaved = ({ code, problems }: Refused): boolean =>
  NO_ANSWER.has(code) ||
  code === 'auth_unavailable' ||
  (code === 'conflict' && !problems.includes(IMPORT_CHANGED_SINCE));

export interface Saving {
  bytes: Blob;
  checked: SpreadsheetQuery;
  /** Ends the asking, not what the API is doing. */
  signal: AbortSignal;
  onLost: () => void;
}

/**
 * Saves the courses. When the answer is lost the very same import is sent again: the API says what
 * is there, and makes nothing twice.
 */
export async function save(saving: Saving): Promise<SendEnd<SpreadsheetImportResponse>> {
  const { bytes, checked, signal, onLost } = saving;
  let end = await sendImport(bytes, checked);
  if (end.ok || !NO_ANSWER.has(end.code) || signal.aborted) {
    return end;
  }
  onLost();
  const until = Date.now() + UNTIL_MS;
  for (let wait = FIRST_MS; Date.now() < until; wait = EVERY_MS) {
    await pause(wait, signal);
    if (signal.aborted) {
      return end;
    }
    end = await sendImport(bytes, checked);
    if (end.ok || !mayBeSaved(end)) {
      return end;
    }
  }
  return end;
}
