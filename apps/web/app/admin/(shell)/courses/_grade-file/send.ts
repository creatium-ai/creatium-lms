import { GradeFileCheckResponse, GradeFileResponse } from '@open-lms/contracts';
import { sender, type Send } from '../../people/_import/send';

const pathOf = (courseId: string): string =>
  `/admin-api/courses/${encodeURIComponent(courseId)}/grades`;

/** Asks what the file would correct. */
export const sendCheck = (courseId: string): Send<GradeFileCheckResponse> =>
  sender(`${pathOf(courseId)}/check`, GradeFileCheckResponse);

/** Sends the file again, to be saved as the check showed it. Leaving the page does not stop it. */
export const sendGrades = (courseId: string, bytes: Blob, seen: string) =>
  sender(`${pathOf(courseId)}?seen=${seen}`, GradeFileResponse)(
    bytes,
    new AbortController().signal,
  );
