import 'server-only';
import {
  CourseParams,
  RemovedItemsQuery,
  type RemovedItem,
  type RemovedItemList,
} from '@open-lms/contracts';
import type { Course } from '../../../../_api/course-shape';
import { fetchRemovedItems } from '../../../../_api/removed-items';
import { failureOf, type Failure } from '../_actions/outcome';

export interface RemovedView {
  lessons: RemovedItem[];
  /** Where the older ones begin, or null when these are all. */
  next: string | null;
}

const viewOf = ({ items, nextCursor }: RemovedItemList): RemovedView => ({
  lessons: items,
  next: nextCursor,
});

/** Null when nothing can have been taken out, or when that could not be read: the page goes on. */
export async function loadRemoved({
  id,
  moduleCounts,
}: Pick<Course, 'id' | 'moduleCounts'>): Promise<RemovedView | null> {
  if (moduleCounts === undefined) {
    return null;
  }
  const answer = await fetchRemovedItems(id);
  return answer.ok ? viewOf(answer.data) : null;
}

export type OlderResult = { kind: 'older'; page: RemovedView } | Failure;

const Question = CourseParams.extend(RemovedItemsQuery.pick({ cursor: true }).required().shape);

/** The page after those on screen. A server action can be called with anything. */
export async function loadOlder(courseId: unknown, cursor: unknown): Promise<OlderResult> {
  const question = Question.safeParse({ courseId, cursor });
  if (!question.success) {
    return { kind: 'failed', requestId: null };
  }
  const answer = await fetchRemovedItems(question.data.courseId, question.data.cursor);
  return answer.ok ? { kind: 'older', page: viewOf(answer.data) } : failureOf(answer);
}
