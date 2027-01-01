'use client';

import type { GradeFileCheckResponse, GradeFileResponse } from '@open-lms/contracts';
import { saveAgain } from '../../people/_import/save-again';
import { useFileRun, type FileFlow, type FileRun } from '../../people/_import/useFileRun';
import * as C from './copy';
import { sendCheck, sendGrades } from './send';

export type GradeFileRun = FileRun<GradeFileCheckResponse, GradeFileResponse>;

const flowOf = (courseId: string): FileFlow<GradeFileCheckResponse, GradeFileResponse> => ({
  sendCheck: sendCheck(courseId),
  canSave: ({ seen }) => seen !== undefined,
  save: (bytes, { seen = '' }, saving) =>
    saveAgain({ ...saving, send: () => sendGrades(courseId, bytes, seen) }),
  words: {
    refusedFile: C.refusedFile,
    refusalText: C.refusalText,
    unsureTitle: C.UNSURE_TITLE,
    unsure: C.UNSURE,
  },
});

/** One file of scores from choosing it to its result. */
export const useGradeFile = (courseId: string): GradeFileRun => useFileRun(flowOf(courseId));
