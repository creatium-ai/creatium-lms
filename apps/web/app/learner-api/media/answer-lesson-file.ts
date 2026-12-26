import type { ServerResponse } from 'node:http';
import { answerWith, askerOf, type AskedWithCookies } from './answer-with';
import type { FileSource } from './pass-on';
import { sendLessonFile, type FileAt } from './send-lesson-file';

type Query = Partial<Record<string, string | string[]>>;

const one = (value: string | string[] | undefined): string =>
  typeof value === 'string' ? value : '';

export const itemIn = (query: Query): FileAt => ({
  courseId: one(query.courseId),
  itemId: one(query.itemId),
});

export const fileIn = (query: Query): FileAt => ({ fileId: one(query.fileId) });

/** Answers the file of a lesson, for whoever these cookies say is signed in. */
export function answerLessonFile(
  req: AskedWithCookies & { query: Query },
  res: ServerResponse,
  at: FileAt,
  source?: FileSource,
): Promise<void> {
  const what = { at, download: one(req.query.download) === 'true' };
  return answerWith(req, res, (asked) => sendLessonFile(asked, what, askerOf(req), source));
}
