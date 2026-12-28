'use client';

import {
  IMPORT_CHANGED_SINCE,
  type SpreadsheetCheckResponse,
  type SpreadsheetImportResponse,
} from '@open-lms/contracts';
import { saveAgain } from '../../people/_import/save-again';
import {
  useFileRun,
  type FileFlow,
  type FileRun,
  type FileStage,
} from '../../people/_import/useFileRun';
import * as C from '../_copy/spreadsheet';
import { sendCheck, sendImport } from './send';

export type SpreadsheetStage = FileStage<SpreadsheetCheckResponse, SpreadsheetImportResponse>;
export type SpreadsheetRun = FileRun<SpreadsheetCheckResponse, SpreadsheetImportResponse>;

const FLOW: FileFlow<SpreadsheetCheckResponse, SpreadsheetImportResponse> = {
  sendCheck: (bytes, signal) => sendCheck(bytes, signal),
  canSave: ({ checked }) => checked !== undefined,
  save: (bytes, { checked }, saving) => {
    if (!checked) {
      throw new Error('a file with a fault cannot be saved');
    }
    return saveAgain({
      ...saving,
      send: () => sendImport(bytes, checked),
      settledBy: [C.TOO_MANY_CATEGORIES, IMPORT_CHANGED_SINCE],
    });
  },
  words: {
    refusedFile: C.refusedFile,
    refusalText: C.refusalText,
    unsureTitle: C.UNSURE_TITLE,
    unsure: C.UNSURE,
  },
};

/** One file of courses from choosing it to its result. */
export const useSpreadsheet = (): SpreadsheetRun => useFileRun(FLOW);
