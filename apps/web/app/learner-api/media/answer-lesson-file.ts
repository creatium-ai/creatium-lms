import type { ServerResponse } from 'node:http';
import { answerWith, askerOf, type AskedWithCookies } from './answer-with';
import { OWN_HEADERS, type FileSource } from './pass-on';
import { sendLessonFile, type FileAt, type LearnersFile } from './send-lesson-file';

type Query = Partial<Record<string, string | string[]>>;

const one = (value: string | string[] | undefined): string =>
  typeof value === 'string' ? value : '';

export const itemIn = (query: Query): LearnersFile => ({
  courseId: one(query.courseId),
  itemId: one(query.itemId),
  ...(query.fileId === undefined ? {} : { opened: one(query.fileId) }),
});

export const fileIn = (query: Query): FileAt => ({ fileId: one(query.fileId) });

const SEE_OTHER = 303;
const REFUSED = 400;
const NOT_THAT_RANGE = 416;

/** The page of the lesson says what is the matter, and has the file it has now. */
function toLesson({ courseId, itemId }: LearnersFile): Response {
  const [course, item] = [courseId, itemId].map(encodeURIComponent);
  const location = `/courses/${course}/items/${item}`;
  return new Response(null, { status: SEE_OTHER, headers: { ...OWN_HEADERS, location } });
}

const isRefused = ({ status }: Response): boolean => status >= REFUSED && status !== NOT_THAT_RANGE;

/** Answers the file of a lesson, for whoever these cookies say is signed in. */
export function answerLessonFile(
  req: AskedWithCookies & { query: Query },
  res: ServerResponse,
  at: FileAt,
  source?: FileSource,
): Promise<void> {
  const what = { at, download: one(req.query.download) === 'true' };
  // Only a tab of its own can go elsewhere. A frame would show the lesson inside the lesson.
  const isTab = req.headers['sec-fetch-dest'] === 'document' && !what.download;
  return answerWith(req, res, async (asked) => {
    const answer = await sendLessonFile(asked, what, askerOf(req), source);
    return isTab && 'courseId' in at && isRefused(answer) ? toLesson(at) : answer;
  });
}
