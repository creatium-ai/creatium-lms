import { LessonFileType } from '@open-lms/contracts';
import {
  OWN_HEADERS,
  PART_HEADERS,
  refuse,
  sendFrom,
  type Asker,
  type FileRequest,
  type FileSource,
  type Rules,
} from './pass-on';

const ID = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const UNAUTHENTICATED = 401;
const NOT_FOUND = 404;

/**
 * The API says how a file may be shown: a PDF in the page, anything else as a download. Without a
 * word from it, a file is a download too, and no other site may show it.
 */
const LESSON_FILE: Rules = {
  typeOf: (answer) => LessonFileType.safeParse(answer.headers.get('content-type')).data ?? null,
  own: { ...OWN_HEADERS, 'content-disposition': 'attachment', 'x-frame-options': 'SAMEORIGIN' },
  passedOn: [...PART_HEADERS, 'cache-control', 'content-disposition', 'content-security-policy'],
};

/** An item of a course as its learner opens it, or a file as its author does. */
export type FileAt = LearnersFile | { fileId: string };
export interface LearnersFile {
  courseId: string;
  itemId: string;
  /** The file the lesson had when it was opened: the API refuses if it has another by now. */
  opened?: string;
}

function pathOf(at: FileAt, download: boolean): string | null {
  if (!Object.values(at).every((id) => ID.test(id))) {
    return null;
  }
  const path =
    'courseId' in at
      ? `/me/courses/${at.courseId}/items/${at.itemId}/file`
      : `/lesson-files/${at.fileId}/file`;
  const query = new URLSearchParams({
    ...('opened' in at && at.opened !== undefined ? { fileId: at.opened } : {}),
    ...(download ? { download: 'true' } : {}),
  }).toString();
  return query ? `${path}?${query}` : path;
}

/** The PDF, Word file or slide deck of a lesson. */
export async function sendLessonFile(
  request: FileRequest,
  { at, download }: { at: FileAt; download: boolean },
  { signIn, ...lms }: Asker,
  source?: FileSource,
): Promise<Response> {
  const path = pathOf(at, download);
  if (path === null) {
    return refuse(NOT_FOUND, 'not_found');
  }
  if (signIn === null) {
    return refuse(UNAUTHENTICATED, 'unauthenticated');
  }
  return sendFrom(request, { path, signIn, ...lms }, LESSON_FILE, source);
}
