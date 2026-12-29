import 'server-only';
import { ChangeEnrolmentBody, EnrolmentParams, OwnDueDate } from '@open-lms/contracts';
import { z } from 'zod';
import type { ApiFailure } from '../../../../_api/admin-call';
import { changeEnrolment } from '../../../../_api/courses';
import { ROUND_SIZE } from '../_enrol/rounds';
import { LEARNERS_PAGE_SIZE } from '../_learners/load';
import { isMoved, type DueResult } from './due';
import { failureOf } from './outcome';

/**
 * `after_end`: the due date is after the day access ends. `before_due`: access would end before the
 * due date. `end_past`: the end has passed. `moved` covers either of the two days here.
 */
export type DatesResult =
  DueResult | { kind: 'after_end' } | { kind: 'before_due' } | { kind: 'end_past' };

const isAhead = (at: string): boolean => Date.parse(at) > Date.now();

// The end is refused as moved without a field of its own.
const hasMoved = (answer: ApiFailure, endsAt: string | null | undefined): boolean =>
  isMoved(answer) || (answer.kind === 'conflict' && endsAt !== undefined);

// The API names the field; whether the day itself has passed says which of its two reasons it is.
function refusalOf(answer: ApiFailure, { due, endsAt }: ChangeEnrolmentBody): DatesResult {
  const refused = (path: string) => answer.kind === 'invalid' && answer.paths.includes(path);
  if (refused('body.due.at')) {
    return { kind: due?.kind === 'fixed' && isAhead(due.at) ? 'after_end' : 'past' };
  }
  if (refused('body.endsAt')) {
    return { kind: endsAt && isAhead(endsAt) ? 'before_due' : 'end_past' };
  }
  return hasMoved(answer, endsAt) ? { kind: 'moved' } : failureOf(answer);
}

/** Another due date or day access ends, or none, for one person. */
export async function setDates(
  courseId: unknown,
  userId: unknown,
  change: unknown,
): Promise<DatesResult> {
  const params = EnrolmentParams.safeParse({ courseId, userId });
  const body = ChangeEnrolmentBody.safeParse(change);
  if (!params.success || !body.success) {
    return { kind: 'failed', requestId: null };
  }
  const answer = await changeEnrolment(params.data.courseId, params.data.userId, body.data);
  return answer.ok ? { kind: 'done' } : refusalOf(answer, body.data);
}

const Person = z.strictObject({ userId: EnrolmentParams.shape.userId, dueWas: OwnDueDate });
const BulkDue = z.strictObject({
  courseId: EnrolmentParams.shape.courseId,
  due: OwnDueDate,
  people: z.array(Person).min(1).max(LEARNERS_PAGE_SIZE),
});

export interface DueAnswer {
  userId: string;
  result: DatesResult;
}

/** Validate the whole page first. Each person then has an independent check and result. */
export async function setBulkDue(input: unknown): Promise<DueAnswer[]> {
  const parsed = BulkDue.safeParse(input);
  if (!parsed.success) {
    return [];
  }
  const { courseId, due, people } = parsed.data;
  if (new Set(people.map(({ userId }) => userId.toLowerCase())).size !== people.length) {
    return [];
  }
  const save = async ({ userId, dueWas }: z.infer<typeof Person>): Promise<DueAnswer> => {
    const result = await setDates(courseId, userId, { due, dueWas }).catch(
      () => ({ kind: 'unreachable' }) as const,
    );
    return { userId, result };
  };
  const answers: DueAnswer[] = [];
  for (let i = 0; i < people.length; i += ROUND_SIZE) {
    answers.push(...(await Promise.all(people.slice(i, i + ROUND_SIZE).map(save))));
  }
  return answers;
}
