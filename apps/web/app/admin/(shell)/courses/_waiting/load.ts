import 'server-only';
import type { WaitingChange } from '@open-lms/contracts';
import type { Course } from '../../../../_api/course-shape';
import { loadWaitingChanges } from '../../../../_api/waiting-changes';

/** What waits, or `unread` when that could not be asked: the page then says so. */
export type WaitingView = readonly WaitingChange[] | 'unread';

/**
 * What waits in a course. A person can still decide when assistants are switched off by now, or the
 * course was unpublished, so neither is asked first. An LMS from before this has nothing.
 */
export async function loadWaiting({ id }: Pick<Course, 'id'>): Promise<WaitingView> {
  const answer = await loadWaitingChanges(id);
  if (answer.ok) {
    return answer.data.changes;
  }
  return answer.kind === 'not_found' ? [] : 'unread';
}
