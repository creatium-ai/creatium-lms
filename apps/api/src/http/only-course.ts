import { type Principal } from '../auth/principal.js';
import { ApiError } from '../errors.js';
import { type Access } from './access.js';

const ONE_COURSE = '/me/courses/:courseId';

/**
 * What the pages of a course ask for besides the course. Each of these looks up what is the
 * person's own, or is the company's for everyone. A route that is not here is closed.
 */
const BESIDE_THE_COURSE: ReadonlySet<string> = new Set([
  'get /me',
  'get /me/brand',
  'get /me/brand/background',
  'get /me/brand/fonts/:slot',
  'get /me/brand/icon',
  'get /me/brand/logo',
  'get /me/company-policies/:id',
  'get /me/company-policies/open',
  'post /me/company-policies/:id/accept',
  // These name no course, so each of them asks whether it is the one the person came for.
  'get /me/certificates/:certificateId/download',
  'post /me/launches/:launchId/result',
  'post /me/attempts/:attemptId/complete',
  'post /me/attempts/:attemptId/playback',
  'post /me/attempts/:attemptId/progress',
  'get /me/attempts/:attemptId/sessions',
  'put /me/attempts/:attemptId/sessions',
  'get /me/attempts/:attemptId/sessions/:dateId/calendar',
  'post /me/attempts/:attemptId/sessions/:dateId/join',
  'get /me/attempts/:attemptId/question-tries',
  'post /me/attempts/:attemptId/question-tries',
  'post /me/attempts/:attemptId/question-tries/:tryId/answers',
  'get /me/attempts/:attemptId/entries',
  'post /me/attempts/:attemptId/entries',
  'put /me/attempts/:attemptId/entries/:entryId',
  'delete /me/attempts/:attemptId/entries/:entryId',
  'post /me/attempts/:attemptId/poll',
  'get /me/attempts/:attemptId/hand-ins',
  'post /me/attempts/:attemptId/hand-ins',
  'put /me/attempts/:attemptId/hand-in-files/:fileId',
  'delete /me/attempts/:attemptId/hand-in-files/:fileId',
  'get /me/attempts/:attemptId/hand-in-files/:fileId',
  'post /me/attempts/:attemptId/hand-in-files/:fileId/copy',
  'post /me/attempts/:attemptId/peer-reviews',
  'post /me/attempts/:attemptId/peer-reviews/:reviewId',
  'get /me/videos/:videoId/captions/:language',
]);

interface Asked {
  method: string;
  path: string;
  access: Access;
}

const isOfCourse = (path: string): boolean =>
  path === ONE_COURSE || path.startsWith(`${ONE_COURSE}/`);

function courseIn(params: unknown): string | undefined {
  const { courseId } = (params ?? {}) as { courseId?: unknown };
  return typeof courseId === 'string' ? courseId.toLowerCase() : undefined;
}

/** Keeps somebody who came from another LMS to the one course they came for. */
export function keepToCourse(
  { onlyCourse }: Principal,
  { method, path, access }: Asked,
  params: unknown,
): void {
  if (onlyCourse === undefined || access === 'public') {
    return;
  }
  const isOpen = isOfCourse(path)
    ? courseIn(params) === onlyCourse
    : BESIDE_THE_COURSE.has(`${method} ${path}`);
  if (access !== 'signed-in' || !isOpen) {
    throw new ApiError('forbidden', 'You can open only the course you came for');
  }
}
