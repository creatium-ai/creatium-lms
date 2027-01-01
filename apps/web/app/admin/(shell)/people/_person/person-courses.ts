import 'server-only';
import {
  type CourseCover,
  PersonCourseList,
  PersonParams,
  type Permission,
  type PersonCourse,
} from '@open-lms/contracts';
import { callAdminApi, type ApiFailure, type ApiResult } from '../../../../_api/admin-call';
import { toScores, type Score } from '../../courses/_scores/score-words';

/** One course on the person's page. */
export interface PersonCourseRow extends CourseCover {
  id: string;
  title: string;
  state: 'not_started' | 'in_progress' | 'completed';
  /** Completed, and taken again now for a new certificate. */
  renewing?: true;
  /** From 0 to 1. */
  share: number;
  /** Empty while nothing was reported. */
  scores: Score[];
  /** Not published now, so it is in no count of their courses. */
  draft: boolean;
}

export type PersonCoursesView =
  /** `more`: the person has enrollments that were not looked at, or not all of them are here. */
  | { kind: 'given'; courses: PersonCourseRow[]; more: boolean; interrupted?: true }
  /** They could not be read just now. The rest of the person's page is still shown. */
  | { kind: 'problem' };

const READ_PROGRESS: Permission = 'progress.read';
/** How many are shown, and how many enrollments are read at a time. */
const PAGE_SIZE = 50;
/** How many pages are read at most to find that many. */
const MOST_PAGES = 10;

export interface CoursesViewer {
  permissions: readonly Permission[];
  unitRoles?: readonly { permissions: readonly Permission[] }[];
}

export const readsProgress = ({ permissions, unitRoles = [] }: CoursesViewer): boolean =>
  permissions.includes(READ_PROGRESS) ||
  unitRoles.some((held) => held.permissions.includes(READ_PROGRESS));

function toRow({ course, attempt, completedAt, renewing, scores }: PersonCourse): PersonCourseRow {
  const { published, ...shown } = course;
  const about = { ...shown, scores: toScores(scores), draft: !published };
  if (completedAt !== null) {
    return { ...about, state: 'completed', share: 1, ...(renewing ? { renewing } : {}) };
  }
  return attempt === null
    ? { ...about, state: 'not_started', share: 0 }
    : { ...about, state: 'in_progress', share: attempt.progress };
}

interface Found {
  courses: PersonCourseRow[];
  next: string | null;
  interrupted?: true;
}

const retryable = ({ kind }: ApiFailure): boolean =>
  kind === 'unavailable' || kind === 'error' || kind === 'unreadable';

/**
 * The API lists removed enrollments among the others and cannot leave them out, so it is asked for
 * the next page until there are enough current ones.
 */
async function findCurrent(
  id: string,
  held: Found = { courses: [], next: null },
  pagesLeft = MOST_PAGES,
): Promise<ApiResult<Found>> {
  const query = new URLSearchParams({ limit: String(PAGE_SIZE) });
  if (held.next !== null) {
    query.set('cursor', held.next);
  }
  const answer = await callAdminApi({
    path: `/progress/people/${id}/courses?${query}`,
    shape: PersonCourseList,
  });
  if (!answer.ok) {
    // Keep earlier rows on a read failure, never when the person or access is gone.
    return retryable(answer) && held.courses.length > 0
      ? { ok: true, data: { ...held, interrupted: true } }
      : answer;
  }
  const { items, nextCursor: next } = answer.data;
  const current = items.filter(({ removedAt }) => removedAt === null).map(toRow);
  const found = { courses: [...held.courses, ...current], next };
  const isDone = next === null || found.courses.length >= PAGE_SIZE || pagesLeft === 1;
  return isDone ? { ok: true, data: found } : findCurrent(id, found, pagesLeft - 1);
}

/**
 * The courses a person has now, newest first. Null for a viewer who may not see how this person
 * is doing: nothing is said of courses then.
 */
export async function loadPersonCourses(
  viewer: CoursesViewer,
  rawId: unknown,
): Promise<PersonCoursesView | null> {
  const params = PersonParams.safeParse({ id: rawId });
  if (!readsProgress(viewer) || !params.success) {
    return null;
  }
  const answer = await findCurrent(params.data.id);
  if (answer.ok) {
    const { courses, next, ...status } = answer.data;
    const more = next !== null || courses.length > PAGE_SIZE;
    return { kind: 'given', courses: courses.slice(0, PAGE_SIZE), more, ...status };
  }
  return answer.kind === 'not_found' || answer.kind === 'forbidden' ? null : { kind: 'problem' };
}
