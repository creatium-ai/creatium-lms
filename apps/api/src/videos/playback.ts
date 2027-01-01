import { type Playback } from '@open-lms/contracts';
import {
  grantPlayback,
  type Database,
  type PlaybackRefusal,
  type PlaybackRequest,
} from '@open-lms/db';
import { ApiError } from '../errors.js';
import { type Log } from '../http/request-context.js';
import { logLearned } from '../learning/log-events.js';

export const MEDIA_PATH = '/media/videos';

const REFUSED: Record<PlaybackRefusal, () => ApiError> = {
  not_found: () => new ApiError('not_found', 'There is nothing of yours at this address'),
  item_not_found: () => new ApiError('not_found', 'This item is no longer part of the course'),
  opens_after: () => new ApiError('opens_after', 'This lesson is not open yet'),
  not_enrolled: () => new ApiError('not_enrolled', 'You are not enrolled in this course'),
  not_published: () =>
    new ApiError('course_not_published', 'This course is not available right now'),
  deactivated: () => new ApiError('deactivated', 'This account is deactivated'),
  access_ended: () => new ApiError('access_ended', 'Your access to this course has ended'),
  superseded: () =>
    new ApiError('launch_superseded', 'This course was opened again, so this player stops here'),
  no_file: () => new ApiError('conflict', 'This course does not play an uploaded file'),
};

/** Keep the original language list for older players, including its order and omission when empty. */
export function playbackCaptions(
  captionSavedAt: Record<string, string>,
): Pick<Playback, 'captions' | 'captionSavedAt'> {
  const languages = Object.keys(captionSavedAt).sort();
  return languages.length ? { captions: languages as Playback['captions'], captionSavedAt } : {};
}

/** A fresh address for the learner's player. */
export async function playbackFor(
  db: Database,
  request: PlaybackRequest,
  log: Log,
): Promise<Playback> {
  const granted = await grantPlayback(db, request);
  if (granted.status !== 'granted') {
    throw REFUSED[granted.status]();
  }
  logLearned(log, granted.events);
  return {
    url: `${MEDIA_PATH}/${granted.token}`,
    expiresAt: granted.expiresAt.toISOString(),
    expiresInSeconds: granted.expiresInSeconds,
    videoId: granted.videoId,
    contentType: granted.contentType as Playback['contentType'],
    ...playbackCaptions(granted.captionSavedAt),
  };
}
