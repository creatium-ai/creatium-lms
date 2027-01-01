import 'server-only';
import {
  GIVE_COURSES_LIMITS,
  GIVE_COURSES_CHANGED_SINCE,
  GiveCoursesBody,
  GiveCoursesCheckBody,
  type GiveCoursesCheckResponse,
  type GiveCoursesResponse,
} from '@open-lms/contracts';
import { z } from 'zod';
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

async function countPart(choice: unknown): Promise<Counted> {
  const body = GiveCoursesCheckBody.safeParse(choice);
  if (!body.success) {
    return UNREAD;
  }
  const answer = await checkGiveCourses(body.data);
  return answer.ok ? { kind: 'counted', counts: answer.data } : refused(answer);
}

/** One course for more people than one save takes. */
const Many = z.object({
  userIds: z.array(z.string()).min(GIVE_COURSES_LIMITS.people + 1),
  courseIds: z.tuple([z.string()]),
});

/** Two parts of the people together. No `seen`: these are not saved in one go. */
const both = (
  a: GiveCoursesCheckResponse,
  b: GiveCoursesCheckResponse,
): GiveCoursesCheckResponse => ({
  ...a,
  seen: undefined,
  people: a.people + b.people,
  new: a.new + b.new,
  returns: a.returns + b.returns,
  existing: a.existing + b.existing,
  haveIt: [...a.haveIt, ...b.haveIt],
  peopleLeftOut: [...a.peopleLeftOut, ...b.peopleLeftOut],
});

/** What the choice comes to. One course can be for any number of people, counted part by part. */
export async function countChoice(choice: unknown): Promise<Counted> {
  const many = Many.safeParse(choice);
  if (!many.success) {
    return countPart(choice);
  }
  const { userIds } = many.data;
  let counts: GiveCoursesCheckResponse | null = null;
  for (let at = 0; at < userIds.length; at += GIVE_COURSES_LIMITS.people) {
    const some = userIds.slice(at, at + GIVE_COURSES_LIMITS.people);
    const answer = await countPart({ ...(choice as object), userIds: some });
    if (answer.kind !== 'counted') {
      return answer;
    }
    counts = counts === null ? answer.counts : both(counts, answer.counts);
  }
  return counts === null ? UNREAD : { kind: 'counted', counts };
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
