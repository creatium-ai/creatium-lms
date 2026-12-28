import {
  SpreadsheetCheckResponse,
  SpreadsheetImportResponse,
  type SpreadsheetQuery,
} from '@open-lms/contracts';
import { sender } from '../../people/_import/send';

const PATH = '/admin-api/courses/spreadsheet';

/** Asks what courses the file would make. */
export const sendCheck = sender(`${PATH}/check`, SpreadsheetCheckResponse);

/**
 * Sends the file again, to be saved as the check showed it. Never stopped by leaving the page: the
 * API saves every course in one go, whether or not the page hears of it.
 */
export const sendImport = (bytes: Blob, { send, seen }: SpreadsheetQuery) =>
  sender(`${PATH}?send=${send}&seen=${seen}`, SpreadsheetImportResponse)(
    bytes,
    new AbortController().signal,
  );
