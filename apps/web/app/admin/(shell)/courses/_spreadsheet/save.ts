import {
  IMPORT_CHANGED_SINCE,
  type SpreadsheetImportResponse,
  type SpreadsheetQuery,
} from '@open-lms/contracts';
import { pause } from '../../people/_import/find-out';
import { NO_ANSWER, type Refused, type SendEnd } from '../../people/_import/send';
import { TOO_MANY_CATEGORIES } from '../_copy/spreadsheet';
import { sendImport } from './send';

const FIRST_MS = 5_000;
const EVERY_MS = 10_000;
const UNTIL_MS = 3 * 60_000;

/** Whether the first import may still be running, or be saved without this page knowing. */
export const mayBeSaved = ({ code, problems }: Refused): boolean =>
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

export interface Saved {
  end: SendEnd<SpreadsheetImportResponse>;
  /** An answer was lost, and nothing since says whether the courses are there. */
  unsure: boolean;
}

/** Only these say what became of an import whose answer was lost: both refusals look for it first. */
const settles = (end: Saved['end']): boolean =>
  end.ok || end.problems.includes(IMPORT_CHANGED_SINCE) || end.code === TOO_MANY_CATEGORIES;

/**
 * Saves the courses. When the answer is lost the very same import is sent again: the API says what
 * is there, and makes nothing twice.
 */
export async function save(saving: Saving): Promise<Saved> {
  const { bytes, checked, signal, onLost } = saving;
  let end = await sendImport(bytes, checked);
  if (end.ok || !NO_ANSWER.has(end.code)) {
    return { end, unsure: false };
  }
  if (!signal.aborted) {
    onLost();
  }
  const until = Date.now() + UNTIL_MS;
  for (let wait = FIRST_MS; !signal.aborted && Date.now() < until; wait = EVERY_MS) {
    await pause(wait, signal);
    if (signal.aborted) {
      break;
    }
    end = await sendImport(bytes, checked);
    if (end.ok || !mayBeSaved(end)) {
      break;
    }
  }
  return { end, unsure: !settles(end) };
}
