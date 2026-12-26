import {
  type CourseContentInput,
  type CourseWas,
  type ItemContentInput,
  type LibraryContentInput,
  type UpdateCourseBody,
} from '@open-lms/contracts';
import {
  findLtiTool,
  type CourseContentValues,
  type CourseRow,
  type CourseSeen,
  type Database,
} from '@open-lms/db';
import { ApiError } from '../errors.js';
import { type Log } from '../http/request-context.js';
import { type LtiContext } from '../lti/context.js';
import { toContentValues } from './course-shapes.js';

/** `at` is where the content is in what was sent. */
export const noSuchTool = (at = 'content'): ApiError =>
  new ApiError('validation_failed', 'There is no such LTI tool', [
    { path: `${at}.toolId`, message: 'Choose a registered LTI tool' },
  ]);

/** Names the fields, not what is in them now: whoever may read the course asks for that. */
export const changedMeanwhile = (fields: readonly string[]): ApiError =>
  new ApiError(
    'conflict',
    'Someone else changed this course, so nothing was saved',
    fields.map((path) => ({ path, message: 'Someone else changed this' })),
  );

type SentContent = CourseContentInput | ItemContentInput | LibraryContentInput;

/** A launch hands over a signed token, so it goes to https, unless the install allows http. */
export const mayOpenAt =
  (lti: () => LtiContext) =>
  (url: string): boolean =>
    new URL(url).protocol !== 'http:' || lti().settings.allowHttpTools;

/** What was sent has an http address, or takes that of a tool from when http was allowed. */
export const notOverHttps = (hasAddress: boolean, at = 'content'): ApiError =>
  new ApiError('validation_failed', 'An LTI tool opens over https', [
    hasAddress
      ? { path: `${at}.url`, message: 'Give an https address' }
      : { path: `${at}.toolId`, message: 'This tool has an http address; change it first' },
  ]);

/** Refuses a course or a library item that would open its tool over http. */
export async function requireHttps(
  db: () => Database,
  { organisationId }: { organisationId: string },
  content: SentContent | undefined,
  lti: () => LtiContext,
): Promise<void> {
  if (content?.kind !== 'lti') {
    return;
  }
  const url =
    content.url ?? (await findLtiTool(db(), organisationId, content.toolId))?.targetLinkUri;
  if (url && !mayOpenAt(lti)(url)) {
    throw notOverHttps(content.url !== undefined);
  }
}

export async function valuesOf(
  db: () => Database,
  principal: { organisationId: string },
  content: CourseContentInput,
  lti: () => LtiContext,
): Promise<CourseContentValues> {
  await requireHttps(db, principal, content, lti);
  return toContentValues(content);
}

const pictureChange = ({
  thumbnailUrl,
  coverPhoto,
}: Pick<UpdateCourseBody, 'thumbnailUrl' | 'coverPhoto'>) => ({
  ...(thumbnailUrl === undefined ? {} : { thumbnailUrl }),
  ...(coverPhoto === undefined ? {} : { coverPhoto }),
});

/** The fields that were sent, less the content. An empty text takes the field away. */
export const changesOf = ({
  category,
  coverPhoto,
  description,
  objectives,
  title,
  thumbnailUrl,
}: Omit<UpdateCourseBody, 'was'>) => ({
  ...(title === undefined ? {} : { title }),
  ...(description === undefined ? {} : { description: description || null }),
  ...(objectives === undefined ? {} : { objectives }),
  ...(category === undefined ? {} : { category: category || null }),
  ...pictureChange({ thumbnailUrl, coverPhoto }),
});

const contentSeen = (content: NonNullable<CourseWas['content']>) => ({
  ...toContentValues(content),
  ...('videoId' in content ? { videoId: content.videoId } : {}),
});

/** What the caller saw before, in the shape of the changes it is compared with. */
export const seenOf = ({ content, ...texts }: CourseWas): CourseSeen => ({
  ...changesOf(texts),
  ...(content === undefined ? {} : { content: content && contentSeen(content) }),
});

// Whether it has one now, not the address: where an author keeps pictures is not for the logs.
export function logThumbnail(log: Log, course: CourseRow): void {
  const set = course.thumbnailUrl !== null;
  log({ level: 'info', msg: 'course thumbnail changed', courseId: course.id, set });
}
