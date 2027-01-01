import 'server-only';
import { CourseLearnersQuery, type LearnerStatus } from '@open-lms/contracts';
import { fetchCourseLearners } from '../../../../_api/courses';
import { problemOf, type ListProblem } from '../../../_list/problem';
import { loadAmong } from './among';
import { amongQuery, statusOf, type Among, type ChosenAmong } from './learner-filter';
import { toRow, type LearnerRow } from './model';

export const LEARNERS_PAGE_SIZE = 50;

export type LearnersView =
  | {
      kind: 'learners';
      status: LearnerStatus;
      /** The one team or group whose people these are. */
      among?: ChosenAmong | null;
      rows: LearnerRow[];
      after: string | null;
      next: string | null;
    }
  | { kind: 'missing' }
  | { kind: 'problem'; problem: ListProblem };
export type Listed = Extract<LearnersView, { kind: 'learners' }>;

function cursorOf(raw: unknown): string | null {
  const cursor = CourseLearnersQuery.shape.cursor.safeParse(raw);
  return cursor.success ? (cursor.data ?? null) : null;
}

const queryOf = (status: LearnerStatus, among: Among | null, after: string | null): string =>
  new URLSearchParams({
    limit: String(LEARNERS_PAGE_SIZE),
    ...(status === 'all' ? {} : { status }),
    ...amongQuery(among),
    ...(after === null ? {} : { cursor: after }),
  }).toString();

/** The API gives one answer for a course and for a team that are gone, so the course is asked for. */
async function withoutAmong(courseId: string, status: LearnerStatus, among: Among) {
  const view = await loadLearners(courseId, undefined, status);
  return view.kind === 'learners'
    ? { ...view, among: { ...among, gone: true as const }, rows: [], next: null }
    : view;
}

/** One page of a course's learners, or of those the filters leave. A page link the API no longer accepts gives the first page. */
export async function loadLearners(
  courseId: string,
  rawAfter: unknown,
  rawStatus?: unknown,
  chosen: Among | null = null,
): Promise<LearnersView> {
  const status = statusOf(rawStatus);
  const after = cursorOf(rawAfter);
  const [answer, among] = await Promise.all([
    fetchCourseLearners(courseId, queryOf(status, chosen, after)),
    chosen && loadAmong(courseId, chosen),
  ]);
  if (answer.ok) {
    const { items, nextCursor } = answer.data;
    return { kind: 'learners', status, among, rows: items.map(toRow), after, next: nextCursor };
  }
  if (answer.kind === 'invalid' && after !== null) {
    return loadLearners(courseId, undefined, status, chosen);
  }
  if (answer.kind === 'not_found' && chosen !== null) {
    return withoutAmong(courseId, status, chosen);
  }
  return answer.kind === 'not_found'
    ? { kind: 'missing' }
    : { kind: 'problem', problem: problemOf(answer) };
}
