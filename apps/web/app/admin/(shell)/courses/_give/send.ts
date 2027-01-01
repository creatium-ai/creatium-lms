import 'server-only';
import {
  GIVE_COURSES_CHANGED_SINCE,
  GiveCoursesBody,
  GiveCoursesCheckBody,
  type GiveCoursesCheckResponse,
  type GiveCoursesResponse,
} from '@open-lms/contracts';
import { couldHaveSaved, type ApiFailure } from '../../../../_api/admin-call';
import { checkGiveCourses, giveCourses } from '../../../../_api/give-courses';
import { failureOf, type Failure } from '../_actions/outcome';

/** The due date is not later than now any more. */
interface Past {
  kind: 'past';
}
export type Counted = { kind: 'counted'; counts: GiveCoursesCheckResponse } | Past | Failure;
export type Saved =
  | { kind: 'saved'; saved: GiveCoursesResponse }
  /** Nothing was saved: it is not what was counted any more. */
  | { kind: 'changed_since' }
  | Past
  | Failure;

const UNREAD = { kind: 'failed', requestId: null } as const;

const refused = (failure: ApiFailure): Past | Failure =>
  failure.kind === 'invalid' && failure.paths.includes('body.due.at')
    ? { kind: 'past' }
    : failureOf(failure);

export async function countChoice(choice: unknown): Promise<Counted> {
  const body = GiveCoursesCheckBody.safeParse(choice);
  if (!body.success) {
    return UNREAD;
  }
  const answer = await checkGiveCourses(body.data);
  return answer.ok ? { kind: 'counted', counts: answer.data } : refused(answer);
}

export async function saveChoice(choice: unknown): Promise<Saved> {
  const body = GiveCoursesBody.safeParse(choice);
  if (!body.success) {
    return UNREAD;
  }
  const answer = await giveCourses(body.data);
  if (answer.ok) {
    return { kind: 'saved', saved: answer.data };
  }
  if (answer.kind === 'conflict' && answer.paths?.includes(GIVE_COURSES_CHANGED_SINCE)) {
    return { kind: 'changed_since' };
  }
  return couldHaveSaved(answer) ? { kind: 'unreachable' } : refused(answer);
}
