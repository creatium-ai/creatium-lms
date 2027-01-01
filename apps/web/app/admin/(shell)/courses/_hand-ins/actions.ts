'use server';

import {
  CourseParams,
  HandInParams,
  HandInsQuery,
  ReviewHandInBody,
  type CourseHandIns,
  type HandInForReview,
} from '@open-lms/contracts';
import { fetchHandIn, fetchHandIns, reviewHandIn } from '../../../../_api/hand-ins';
import { failureOf, type Failure } from '../_actions/outcome';

/** `not_published`: a draft takes no answers, and learners would not see one. */
export type ReviewOutcome = { kind: 'saved' } | { kind: 'not_published' } | Failure;

/** A page of the hand-ins of a course. Null when it could not be read. */
export async function readHandIns(
  courseId: string,
  query: Partial<HandInsQuery>,
): Promise<CourseHandIns | null> {
  const params = CourseParams.safeParse({ courseId });
  const asked = HandInsQuery.safeParse(query);
  if (!params.success || !asked.success) {
    return null;
  }
  const answer = await fetchHandIns(params.data.courseId, asked.data);
  return answer.ok ? answer.data : null;
}

/** One learner's work with all its versions. Null when it is gone or could not be read. */
export async function readHandIn(input: HandInParams): Promise<HandInForReview | null> {
  const params = HandInParams.safeParse(input);
  if (!params.success) {
    return null;
  }
  const answer = await fetchHandIn(params.data);
  return answer.ok ? answer.data : null;
}

export async function answerHandIn(
  input: HandInParams,
  review: ReviewHandInBody,
): Promise<ReviewOutcome> {
  const params = HandInParams.safeParse(input);
  const body = ReviewHandInBody.safeParse(review);
  if (!params.success || !body.success) {
    return { kind: 'failed', requestId: null };
  }
  const answer = await reviewHandIn(params.data, body.data);
  if (answer.ok) {
    return { kind: 'saved' };
  }
  return answer.kind === 'not_published' ? { kind: 'not_published' } : failureOf(answer);
}
