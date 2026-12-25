import 'server-only';
import { CourseLearnersQuery, type LearnerStatus } from '@open-lms/contracts';
import { fetchCourseLearners } from '../../../../_api/courses';
import { problemOf, type ListProblem } from '../../../_list/problem';
import { statusOf } from './learner-filter';
import { toRow, type LearnerRow } from './model';

export const LEARNERS_PAGE_SIZE = 50;

export type LearnersView =
  | {
      kind: 'learners';
      status: LearnerStatus;
      rows: LearnerRow[];
      after: string | null;
      next: string | null;
    }
  | { kind: 'missing' }
  | { kind: 'problem'; problem: ListProblem };

function cursorOf(raw: unknown): string | null {
  const cursor = CourseLearnersQuery.shape.cursor.safeParse(raw);
  return cursor.success ? (cursor.data ?? null) : null;
}

const queryOf = (status: LearnerStatus, after: string | null): string =>
  new URLSearchParams({
    limit: String(LEARNERS_PAGE_SIZE),
    ...(status === 'all' ? {} : { status }),
    ...(after === null ? {} : { cursor: after }),
  }).toString();

/** One page of a course's learners, or of those a filter leaves. A page link the API no longer accepts gives the first page. */
export async function loadLearners(
  courseId: string,
  rawAfter: unknown,
  rawStatus?: unknown,
): Promise<LearnersView> {
  const status = statusOf(rawStatus);
  const after = cursorOf(rawAfter);
  const answer = await fetchCourseLearners(courseId, queryOf(status, after));
  if (answer.ok) {
    const { items, nextCursor } = answer.data;
    return { kind: 'learners', status, rows: items.map(toRow), after, next: nextCursor };
  }
  if (answer.kind === 'invalid' && after !== null) {
    return loadLearners(courseId, undefined, status);
  }
  return answer.kind === 'not_found'
    ? { kind: 'missing' }
    : { kind: 'problem', problem: problemOf(answer) };
}
