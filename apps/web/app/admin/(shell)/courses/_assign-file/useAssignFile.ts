'use client';

import type { AssignFileCheckResponse, AssignFileResponse } from '@open-lms/contracts';
import { saveAgain } from '../../people/_import/save-again';
import {
  useFileRun,
  type FileFlow,
  type FileRun,
  type FileStage,
} from '../../people/_import/useFileRun';
import * as C from '../_copy/assign-file';
import { sendAssign, sendCheck } from './send';

export type AssignStage = FileStage<AssignFileCheckResponse, AssignFileResponse>;
export type AssignRun = FileRun<AssignFileCheckResponse, AssignFileResponse>;

const FLOW: FileFlow<AssignFileCheckResponse, AssignFileResponse> = {
  sendCheck: (bytes, signal) => sendCheck(bytes, signal),
  canSave: ({ seen }) => seen !== undefined,
  save: (bytes, { seen = '' }, saving) =>
    saveAgain({ ...saving, send: () => sendAssign(bytes, seen) }),
  words: {
    refusedFile: C.refusedFile,
    refusalText: C.refusalText,
    unsureTitle: C.UNSURE_TITLE,
    unsure: C.UNSURE,
  },
};

/** One file of assignments from choosing it to its result. */
export const useAssignFile = (): AssignRun => useFileRun(FLOW);
