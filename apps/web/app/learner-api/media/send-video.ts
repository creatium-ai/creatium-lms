import { VideoType } from '@open-lms/contracts';
import { previewVideoAt } from '../../_api/preview-address';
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

/**
 * Passes an uploaded video on from the API to the browser's player. A video being watched takes no
 * sign-in along: the token in its address is the credential, and the API checks who it was given to
 * on every request.
 */

export type { FileRequest as VideoRequest, FileSource as VideoSource } from './pass-on';

const TOKEN = /^[\w-]{1,200}$/;
const ID = /^[\da-f-]{36}$/i;
const UNAUTHENTICATED = 401;
const FORBIDDEN = 403;
const NOT_FOUND = 404;

/** Only a video is let through: anything else would run on this site's own address. */
const VIDEO: Rules = {
  typeOf: (answer) => VideoType.safeParse(answer.headers.get('content-type')).data ?? null,
  own: OWN_HEADERS,
  passedOn: PART_HEADERS,
};

/** The video of a launch, for the player. */
export async function sendVideo(
  request: FileRequest,
  token: string,
  source?: FileSource,
): Promise<Response> {
  return TOKEN.test(token)
    ? sendFrom(request, { path: `/media/videos/${token}` }, VIDEO, source)
    : refuse(FORBIDDEN, 'playback_expired');
}

/** `path` is null where the address of the video names nothing. */
async function sendTo(
  request: FileRequest,
  path: string | null,
  { signIn, lms }: Asker,
  source?: FileSource,
): Promise<Response> {
  if (path === null) {
    return refuse(NOT_FOUND, 'not_found');
  }
  return signIn === null
    ? refuse(UNAUTHENTICATED, 'unauthenticated')
    : sendFrom(request, { path, signIn, lms }, VIDEO, source);
}

/** What a still picture is asked of: a course that plays one video, or a lesson of a course. */
export interface Previewed {
  courseId: string;
  itemId?: string;
}

function stillAt({ courseId, itemId }: Previewed): string | null {
  if (!ID.test(courseId) || (itemId !== undefined && !ID.test(itemId))) {
    return null;
  }
  const at = itemId === undefined ? courseId : `${courseId}/items/${itemId}`;
  return `/me/courses/${at}/video-preview`;
}

/** The video of a course or a lesson nobody started yet, to draw a still picture from. It counts for nothing. */
export const sendPreview = (
  request: FileRequest,
  previewed: Previewed,
  asker: Asker,
  source?: FileSource,
): Promise<Response> => sendTo(request, stillAt(previewed), asker, source);

/** What an author's player asks for. `file` is the video it began with. */
export interface LessonVideo {
  courseId: string;
  itemId: string;
  file?: string;
}

/** The video of a lesson, for an author who looks at the course as its learners see it. */
export const sendLesson = (
  request: FileRequest,
  at: LessonVideo,
  asker: Asker,
  source?: FileSource,
): Promise<Response> => sendTo(request, previewVideoAt(at), asker, source);
