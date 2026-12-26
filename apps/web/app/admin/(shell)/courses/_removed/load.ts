import 'server-only';
import type { RemovedItem } from '@open-lms/contracts';
import type { Course } from '../../../../_api/course-shape';
import { fetchRemovedItems } from '../../../../_api/removed-items';

export interface RemovedView {
  lessons: RemovedItem[];
  /** There are older ones that are not here. */
  hasMore: boolean;
}

/** Null when nothing can have been taken out, or when that could not be read: the page goes on. */
export async function loadRemoved({
  id,
  moduleCounts,
}: Pick<Course, 'id' | 'moduleCounts'>): Promise<RemovedView | null> {
  if (moduleCounts === undefined) {
    return null;
  }
  const answer = await fetchRemovedItems(id);
  return answer.ok
    ? { lessons: answer.data.items, hasMore: answer.data.nextCursor !== null }
    : null;
}
