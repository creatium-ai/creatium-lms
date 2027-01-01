import { CheckedCourseFile, COURSE_FILE_TYPE } from '@open-lms/contracts';
import { ImportedCourse } from '../../../../_api/course-file-answer';
import { noAnswer, notStored, refusalOf, type NotStored } from '../_package/refusal-of';
import { putFile } from '../_upload/put-file';

export type FileEnd = { ok: true; made: ImportedCourse } | NotStored;

export type SendCourseFile = (
  what: { file: File; key: string },
  onSent: (bytes: number) => void,
  signal: AbortSignal,
) => Promise<FileEnd>;

export type CheckEnd = { ok: true; checked: CheckedCourseFile } | NotStored;

export type SendToCheck = (
  what: { file: File; key: string },
  onSent: (bytes: number) => void,
  signal: AbortSignal,
) => Promise<CheckEnd>;

const ADDRESS = '/admin-api/courses/from-file';

/** Sends the file to be looked into. The LMS keeps nothing of it. */
export const checkCourseFile: SendToCheck = async ({ file, key }, onSent, signal) => {
  const to = { url: `${ADDRESS}/check?key=${key}`, type: COURSE_FILE_TYPE, bytes: file };
  const end = await putFile(to, onSent, signal);
  if (end.kind !== 'answered') {
    return noAnswer(end);
  }
  if (!end.good) {
    return refusalOf(end);
  }
  const checked = CheckedCourseFile.safeParse(end.json);
  return checked.success ? { ok: true, checked: checked.data } : notStored('unexpected');
};

/** Sends the file in one go. The answer comes once the LMS has checked it and made the course. */
export const sendCourseFile: SendCourseFile = async ({ file, key }, onSent, signal) => {
  const to = { url: `${ADDRESS}?key=${key}`, type: COURSE_FILE_TYPE };
  const end = await putFile({ ...to, bytes: file }, onSent, signal);
  if (end.kind !== 'answered') {
    return noAnswer(end);
  }
  if (!end.good) {
    return refusalOf(end);
  }
  const made = ImportedCourse.safeParse(end.json);
  return made.success ? { ok: true, made: made.data } : notStored('unexpected');
};
