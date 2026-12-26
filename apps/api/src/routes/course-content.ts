import {
  type CourseContentInput,
  type CourseWas,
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

export const noSuchTool = (): ApiError =>
  new ApiError('validation_failed', 'There is no such LTI tool', [
    { path: 'content.toolId', message: 'Choose a registered LTI tool' },
  ]);

/** Names the fields, not what is in them now: whoever may read the course asks for that. */
export const changedMeanwhile = (fields: readonly string[]): ApiError =>
  new ApiError(
    'conflict',
    'Someone else changed this course, so nothing was saved',
    fields.map((path) => ({ path, message: 'Someone else changed this' })),
  );

// An LTI launch hands over a signed token, so it goes to an https address like the tool's own. A
// course without one takes the tool's, which may date from when http was allowed.
export async function valuesOf(
  db: () => Database,
  principal: { organisationId: string },
  content: CourseContentInput,
  lti: () => LtiContext,
): Promise<CourseContentValues> {
  if (content.kind === 'lti') {
    const url =
      content.url ??
      (await findLtiTool(db(), principal.organisationId, content.toolId))?.targetLinkUri;
    if (url && new URL(url).protocol === 'http:' && !lti().settings.allowHttpTools) {
      throw new ApiError('validation_failed', 'An LTI course opens over https', [
        content.url
          ? { path: 'content.url', message: 'Give an https address' }
          : { path: 'content.toolId', message: 'This tool has an http address; change it first' },
      ]);
    }
  }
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
