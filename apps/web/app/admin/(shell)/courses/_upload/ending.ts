import type { CompletedUpload } from '../../../../_api/course-shape';
import type { Answer, UploadApi, UploadProblem } from './api';

export type RunEnd =
  | { kind: 'done'; course: CompletedUpload }
  /** It cannot go on: `code` is the API's, or `file_unreadable`. `isOver`: that ended it, too. */
  | ({ kind: 'stopped'; isOver?: true } & UploadProblem)
  /** The caller asked it to stop: paused, cancelled or gone from the page. */
  | { kind: 'left' };

// After any other code the upload stays on the list, to carry on or cancel.
const ENDED = new Set(['not_found', 'unsupported_video', 'video_unreadable', 'item_changed']);
export const hasEnded = ({ code, isOver }: Extract<RunEnd, { kind: 'stopped' }>): boolean =>
  isOver === true || ENDED.has(code);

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

export interface CancelTools extends UploadApi {
  cancel: (uploadId: string) => Promise<Answer<unknown>>;
}

/**
 * Throws an upload away. One that the API does not know any more may have become a video first,
 * in another tab or browser, and nothing was canceled then.
 */
export async function throwAway(
  tools: CancelTools,
  uploadId: string,
): Promise<'cancelled' | 'kept' | Extract<RunEnd, { kind: 'done' }>> {
  const answer = await tools.cancel(uploadId);
  if (answer.ok) {
    return 'cancelled';
  }
  if (answer.code !== 'not_found') {
    return 'kept';
  }
  // Only to hear what it became: nothing may go into a course that is published.
  const end = await whatBecameOf(
    { ...tools, complete: (id) => tools.complete(id, false) },
    uploadId,
  );
  if (end.kind === 'done') {
    return end;
  }
  return end.kind === 'stopped' && hasEnded(end) ? 'cancelled' : 'kept';
}
