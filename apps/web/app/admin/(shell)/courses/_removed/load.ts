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

export type PageResult = { kind: 'read'; page: RemovedView } | Failure;

/** A page of the list, or why it did not come. Without a cursor it is the first one. */
export async function readRemoved(courseId: string, cursor?: string): Promise<PageResult> {
  const answer = await fetchRemovedItems(courseId, cursor);
  return answer.ok ? { kind: 'read', page: viewOf(answer.data) } : failureOf(answer);
}

const Question = CourseParams.extend(RemovedItemsQuery.pick({ cursor: true }).required().shape);

/** The page after those on screen. A server action can be called with anything. */
export async function loadOlder(courseId: unknown, cursor: unknown): Promise<PageResult> {
  const question = Question.safeParse({ courseId, cursor });
  return question.success
    ? readRemoved(question.data.courseId, question.data.cursor)
    : { kind: 'failed', requestId: null };
}
