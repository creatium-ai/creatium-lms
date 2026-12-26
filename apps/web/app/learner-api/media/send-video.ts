import { VideoType } from '@open-lms/contracts';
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

/** What a still picture is asked of: a course that plays one video, or a lesson of a course. */
export interface Previewed {
  courseId: string;
  itemId?: string;
}

/** The video of a course or a lesson nobody started yet, to draw a still picture from. It counts for nothing. */
export async function sendPreview(
  request: FileRequest,
  { courseId, itemId }: Previewed,
  { signIn, lms }: Asker,
  source?: FileSource,
): Promise<Response> {
  if (!ID.test(courseId) || (itemId !== undefined && !ID.test(itemId))) {
    return refuse(NOT_FOUND, 'not_found');
  }
  const at = itemId === undefined ? courseId : `${courseId}/items/${itemId}`;
  const path = `/me/courses/${at}/video-preview`;
  return signIn === null
    ? refuse(UNAUTHENTICATED, 'unauthenticated')
    : sendFrom(request, { path, signIn, lms }, VIDEO, source);
}
