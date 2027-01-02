'use client';

import type { EnrolmentListCheckResponse, EnrolmentListResponse } from '@open-lms/contracts';
import { saveAgain } from '../../people/_import/save-again';
import { useFileRun, type FileFlow, type FileRun } from '../../people/_import/useFileRun';
import { refusedFile, UNSURE_TITLE } from '../_copy/assign-file';
import * as C from '../_copy/enrolment-list';
import { sendCheck, sendList } from './send';

export type ListRun = FileRun<EnrolmentListCheckResponse, EnrolmentListResponse>;

const FLOW: FileFlow<EnrolmentListCheckResponse, EnrolmentListResponse> = {
  sendCheck: (bytes, signal) => sendCheck(bytes, signal),
  canSave: ({ seen }) => seen !== undefined,
  save: (bytes, { seen = '' }, saving) =>
    saveAgain({ ...saving, send: () => sendList(bytes, seen) }),
  words: {
    refusedFile,
    refusalText: C.refusalText,
    unsureTitle: UNSURE_TITLE,
    unsure: C.UNSURE,
  },
};

/** One list of another system from choosing it to its result. */
export const useList = (): ListRun => useFileRun(FLOW);
