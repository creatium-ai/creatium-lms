import type { Course } from '../../../../_api/course-shape';
import type { Answer, UploadApi, UploadProblem } from './api';

export type RunEnd =
  | { kind: 'done'; course: Course }
  /** It cannot go on: `code` is the API's, or `file_unreadable`. */
  | ({ kind: 'stopped' } & UploadProblem)
  /** The caller asked it to stop: paused, cancelled or gone from the page. */
  | { kind: 'left' };

// After any other code the upload stays on the list, to carry on or cancel.
const ENDED = new Set(['not_found', 'unsupported_video', 'video_unreadable']);
export const hasEnded = (code: string): boolean => ENDED.has(code);

/** A missing upload is closed. Replaying completion tells us if it is the course video. */
export async function cancelOrFind(
  api: UploadApi & { cancel: (id: string) => Promise<Answer<unknown>> },
  uploadId: string,
): Promise<'canceled' | 'unknown' | Course> {
  const answer = await api.cancel(uploadId);
  if (answer.ok) {
    return 'canceled';
  }
  if (answer.code !== 'not_found') {
    return 'unknown';
  }
  const attached = await api.complete(uploadId, false);
  if (attached.ok) {
    return attached.data;
  }
  return attached.code === 'not_found' ? 'canceled' : 'unknown';
}

/**
 * An upload that cannot be read any more: just made the course's video, in another browser or by
 * an answer that got lost, or really gone. A conflict means that its course was deleted.
 */
export async function whatBecameOf(api: UploadApi, uploadId: string): Promise<RunEnd> {
  const answer = await api.complete(uploadId);
  if (answer.ok) {
    return { kind: 'done', course: answer.data };
  }
  return {
    kind: 'stopped',
    code: answer.code === 'conflict' ? 'not_found' : answer.code,
    limit: answer.limit,
  };
}
