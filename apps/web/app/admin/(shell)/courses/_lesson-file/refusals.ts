import { companyLimitMessage } from '@open-lms/contracts';
import { CHANGED_MESSAGE, CLOSED_MESSAGE } from '../../../_ui/state-copy';
import { lookText } from '../_package/refusals';
import { MAY_BE_KEPT } from './file-copy';

const TOO_LARGE = 'It is larger than this LMS takes. Make it smaller, then choose it again.';
const LOST = 'The connection was lost. Check it, then try again.';
const LOST_AFTER = `No clear answer came back, so the file is not added. ${MAY_BE_KEPT} Trying again may need room for both.`;
const NO_ROOM = 'The LMS has no room for it right now. Ask an admin to make room, then try again.';

/** By the API's code, or one of our own for what never got that far. */
const REASONS: Readonly<Record<string, string>> = {
  empty: lookText('empty'),
  file_unreadable: lookText('unreadable'),
  unsupported_file:
    'It is not a PDF, .docx or .pptx. Save it as one of these, then choose it again.',
  payload_too_large: TOO_LARGE,
  // A proxy in front of the LMS has a limit of its own.
  over_limit: TOO_LARGE,
  company_storage_limit: NO_ROOM,
  storage_unavailable: NO_ROOM,
  validation_failed: 'Its name cannot be used here. Rename it, then choose it again.',
  upload_in_progress: 'The earlier upload is still being checked. Wait a moment and try again.',
  upload_selection_changed: 'This upload can no longer be retried. Choose the file again.',
  interrupted: LOST,
  unreachable: LOST,
  lost_after: LOST_AFTER,
  sign_in_over: 'The sign-in there is over. Choose the file again.',
  access_not_given: 'The LMS was not allowed to read it. Choose it again, then allow it.',
  app_not_working: 'The connection of your company does not work. Tell your admin.',
  file_not_there: 'It cannot be read. It may be gone, or no file that can be copied.',
  provider_unavailable: 'It did not arrive. Try again in a moment.',
  copy_lost: `No clear answer came back, so the file is not added. ${MAY_BE_KEPT} Choose it again.`,
  unauthenticated: 'Your session has ended. Sign in again in another tab, then try again here.',
  auth_unavailable: 'Your sign-in could not be checked just now. Try again in a minute.',
  company_closed: CLOSED_MESSAGE,
  company_changed: CHANGED_MESSAGE,
  forbidden: 'You can no longer add files. Your roles may have changed.',
};
const UNKNOWN = 'Something went wrong on our side. Try again in a moment.';

/** The same file would be refused again for these. */
const FINAL: ReadonlySet<string> = new Set([
  'empty',
  'file_unreadable',
  'unsupported_file',
  'payload_too_large',
  'over_limit',
  'validation_failed',
  'upload_selection_changed',
  'sign_in_over',
  'access_not_given',
  'app_not_working',
  'file_not_there',
  'copy_lost',
  'company_closed',
  'company_changed',
  'forbidden',
]);

export interface FileRefusal {
  code: string;
  /** How much a company may keep, where that is what is full. */
  limit?: number;
  /** A pick works once, so the same one cannot be tried again. */
  isUsed?: boolean;
}

export const mayRetry = ({ code, isUsed }: FileRefusal): boolean => !isUsed && !FINAL.has(code);

/** Why a file was not taken, in one line. */
export function refusalText({ code, limit }: FileRefusal): string {
  if (code === 'company_storage_limit' && limit) {
    return companyLimitMessage('storage', limit);
  }
  return (Object.hasOwn(REASONS, code) ? REASONS[code] : undefined) ?? UNKNOWN;
}
