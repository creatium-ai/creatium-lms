import { ItemLaunchResponse, ItemPage, type Playback } from '@open-lms/contracts';
import { MyOutline } from '../../_api/my-outline';
import { pageLms } from '../../_lms/page-lms';
import { forLms } from '../../_lms/page-param';
import { pictureOf } from '../../admin/(shell)/courses/_cover/picture';
import { COURSES_PATH } from '../../admin/(shell)/courses/_list/list-state';
import { callLearnerApi, mediaAddress, type ClientResult } from '../_client/learner-api';
import type { LessonCalls } from '../_course/calls';
import { PACKAGE_WORDS } from './package-words';
import { previewItemPath, previewPath } from './paths';
import type { PreviewProgress } from './progress';
import { PREVIEW_WORDS, whyNotHere } from './words';

/** On the API, and under this site's own handlers. */
const at = (courseId: string): string => `/courses/${courseId}/preview`;
const lessonAt = (courseId: string, itemId: string): string => `${at(courseId)}/items/${itemId}`;

/** `<course>/items/<lesson>`, as the players name it, among the addresses of the preview. */
const inPreview = (lesson: string): string =>
  `/courses/${lesson.replace('/items/', '/preview/items/')}`;

const refused = (code: string, status: number) =>
  ({ ok: false, failure: { code, status, requestId: null } }) as const;
const NOT_FOUND = refused('not_found', 404);
/** Not a word of the API, which says the same of a course and of a lesson that is not there. */
const COURSE_GONE = refused('course_not_found', 404);

const known = <T>(data: T | null): ClientResult<T> =>
  data === null ? NOT_FOUND : { ok: true, data };

/** Whoever may not change courses any more hears the same as for a course that is not there. */
const isGone = <T>(result: ClientResult<T>): boolean =>
  !result.ok && ['forbidden', 'not_found'].includes(result.failure.code);

async function readPreview(courseId: string): Promise<ClientResult<MyOutline>> {
  const path = `${at(courseId)}/outline`;
  const result = await callLearnerApi({ method: 'GET', path, shape: MyOutline });
  return isGone(result) ? COURSE_GONE : result;
}

/** With a lesson that is not there, the whole course may be gone: that is something else to say. */
async function orCourseGone<T>(
  courseId: string,
  result: ClientResult<T>,
): Promise<ClientResult<T>> {
  if (!isGone(result)) {
    return result;
  }
  const course = await readPreview(courseId);
  return course.ok ? NOT_FOUND : course;
}

async function openLesson(
  courseId: string,
  itemId: string,
): Promise<ClientResult<ItemLaunchResponse>> {
  const path = `${lessonAt(courseId, itemId)}/open`;
  const result = await callLearnerApi({ method: 'POST', path, shape: ItemLaunchResponse });
  return orCourseGone(courseId, result);
}

/** The words around a package. `lesson` is `<course>/items/<item>`. */
async function readWords(courseId: string, lesson: string): Promise<ClientResult<ItemPage>> {
  const path = `/courses/${lesson.replace('/items/', '/preview/items/')}/page`;
  const result = await callLearnerApi({ method: 'GET', path, shape: ItemPage });
  return orCourseGone(courseId, result);
}

/** A file that is not there any more: the player opens the lesson again, as it is by now. */
async function playbackOf(
  progress: PreviewProgress,
  courseId: string,
  itemId: string,
): Promise<ClientResult<Playback>> {
  const result = await openLesson(courseId, itemId);
  if (!result.ok) {
    return result;
  }
  const { playback } = progress.opened(result.data);
  return playback === null ? refused('conflict', 409) : { ok: true, data: playback };
}

const ROOT = '/learner-api';

/**
 * What the lessons of a course ask for while its author looks at it. Only opening a lesson goes to
 * the server, which saves nothing. What a learner's lesson would report stays in this tab.
 */
export const previewCalls = (progress: PreviewProgress, courseId: string): LessonCalls => ({
  readOutline: async (id) => {
    const result = await readPreview(id);
    return result.ok ? { ok: true, data: progress.over(result.data) } : result;
  },
  launchItem: async (id, itemId) => {
    const result = await openLesson(id, itemId);
    return result.ok ? { ok: true, data: progress.opened(result.data) } : result;
  },
  readItemPage: (lesson) => readWords(courseId, lesson),
  confirmFinished: async (attemptId) => known(progress.finish(attemptId)),
  sendPoll: async (attemptId, { optionIds }) => known(progress.answered(attemptId, optionIds)),
  sendProgress: async (attemptId, report) => known(progress.watched(attemptId, report)),
  renewPlayback: (attemptId) => playbackOf(progress, courseId, attemptId),
  // `whyNotHere` stands where a coach or a roleplay would start: neither begins or ends one here.
  launchPractice: async () => NOT_FOUND,
  sendLaunchResult: async () => NOT_FOUND,
  mediaAddress,
  // The address of the video may name its file at the end.
  captionsAddress: ({ url }, language) =>
    forLms(`${ROOT}${url.replace(/video(\?.*)?$/, 'captions')}/${language}`, pageLms()),
  stillAddress: (lesson) => `${ROOT}${inPreview(lesson)}/video`,
  coverOf: (course) => pictureOf({ ...course, thumbnailUrl: null }),
  pictureAddress: (_lesson, pictureId) => `/admin-api/lesson-pictures/${pictureId}`,
  openAddress: (lesson) => `${ROOT}${inPreview(lesson)}/open-page`,
  coursePath: previewPath,
  itemPath: previewItemPath,
  home: { title: 'Courses', href: COURSES_PATH },
  sentTo: (lesson) => progress.sentTo(lesson),
  openAnyway: (itemId) => {
    progress.openAnyway(itemId);
    return (outline) => progress.again(outline);
  },
  whyNotHere,
  words: PREVIEW_WORDS,
  instead: PACKAGE_WORDS,
  // Whether the package itself says that it is done, nobody keeps here.
  closed: ({ id }) => void progress.finish(id),
});
