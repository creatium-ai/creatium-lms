import { COURSE_FILE_TYPE } from '@open-lms/contracts';
import type { z } from 'zod';
import { ImportedCourse } from '../../../../_api/course-file-answer';
import { noAnswer, notStored, refusalOf, type NotStored } from '../_package/refusal-of';
import { putFile } from '../_upload/put-file';

export type FileEnd<Made = ImportedCourse> = { ok: true; made: Made } | NotStored;

export type SendFile<Made> = (
  what: { file: File; key: string },
  onSent: (bytes: number) => void,
  signal: AbortSignal,
) => Promise<FileEnd<Made>>;

interface Target<Made> {
  address: string;
  type: string;
  shape: z.ZodType<Made>;
}

/** Sends the file in one go. The answer comes once the LMS has checked it and made the course. */
export const sendTo =
  <Made>({ address, type, shape }: Target<Made>): SendFile<Made> =>
  async ({ file, key }, onSent, signal) => {
    const end = await putFile({ url: `${address}?key=${key}`, type, bytes: file }, onSent, signal);
    if (end.kind !== 'answered') {
      return noAnswer(end);
    }
    if (!end.good) {
      return refusalOf(end);
    }
    const made = shape.safeParse(end.json);
    return made.success ? { ok: true, made: made.data } : notStored('unexpected');
  };

export const sendCourseFile = sendTo({
  address: '/admin-api/courses/from-file',
  type: COURSE_FILE_TYPE,
  shape: ImportedCourse,
});
