import {
  type CourseContentInput,
  type ItemContentInput,
  type LibraryContentInput,
  type UpdateCourseBody,
} from '@open-lms/contracts';
import { findLtiTool, type CourseContentValues, type CourseRow, type Database } from '@open-lms/db';
import { ApiError } from '../errors.js';
import { type Log } from '../http/request-context.js';
import { type LtiContext } from '../lti/context.js';
import { toContentValues } from './course-shapes.js';

/** `at` is where the content is in what was sent. */
export const noSuchTool = (at = 'content'): ApiError =>
  new ApiError('validation_failed', 'There is no such LTI tool', [
    { path: `${at}.toolId`, message: 'Choose a registered LTI tool' },
  ]);

type SentContent = CourseContentInput | ItemContentInput | LibraryContentInput;

/**
 * An LTI launch hands over a signed token, so it goes to an https address like the tool's own.
 * Content without one takes the tool's, which may date from when http was allowed.
 */
export async function requireHttps(
  db: () => Database,
  { organisationId }: { organisationId: string },
  content: SentContent | undefined,
  lti: () => LtiContext,
  at = 'content',
): Promise<void> {
  if (content?.kind !== 'lti') {
    return;
  }
  const url =
    content.url ?? (await findLtiTool(db(), organisationId, content.toolId))?.targetLinkUri;
  if (url && new URL(url).protocol === 'http:' && !lti().settings.allowHttpTools) {
    throw new ApiError('validation_failed', 'An LTI tool opens over https', [
      content.url
        ? { path: `${at}.url`, message: 'Give an https address' }
        : { path: `${at}.toolId`, message: 'This tool has an http address; change it first' },
    ]);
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
}: UpdateCourseBody) => ({
  ...(title === undefined ? {} : { title }),
  ...(description === undefined ? {} : { description: description || null }),
  ...(objectives === undefined ? {} : { objectives }),
  ...(category === undefined ? {} : { category: category || null }),
  ...pictureChange({ thumbnailUrl, coverPhoto }),
});

// Whether it has one now, not the address: where an author keeps pictures is not for the logs.
export function logThumbnail(log: Log, course: CourseRow): void {
  const set = course.thumbnailUrl !== null;
  log({ level: 'info', msg: 'course thumbnail changed', courseId: course.id, set });
}
