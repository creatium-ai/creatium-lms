import 'server-only';
import {
  CourseHandIns,
  HandInForReview,
  type HandInParams,
  type HandInsQuery,
  type PeerReviewParams,
  type ReviewHandInBody,
} from '@open-lms/contracts';
import { callAdminApi, telling, type ApiResult, type Told } from './admin-call';

const pathOf = (courseId: string): string => `/progress/courses/${courseId}/hand-ins`;

/** The newest work of each learner, of those the caller may see in this course. */
export function fetchHandIns(
  courseId: string,
  { show, limit, cursor }: HandInsQuery,
): Promise<ApiResult<CourseHandIns>> {
  const query = new URLSearchParams({ show, limit: String(limit), ...(cursor && { cursor }) });
  return callAdminApi({ path: `${pathOf(courseId)}?${query.toString()}`, shape: CourseHandIns });
}

/** Every version of one learner's work for one assignment. */
export const fetchHandIn = ({
  courseId,
  handInId,
}: HandInParams): Promise<ApiResult<HandInForReview>> =>
  callAdminApi({ path: `${pathOf(courseId)}/${handInId}`, shape: HandInForReview });

/** Answers it, once. Refused when it was answered or handed in again since it was read. */
export const reviewHandIn = (
  { courseId, handInId }: HandInParams,
  body: ReviewHandInBody,
): Promise<Told<HandInForReview, 'not_published'>> =>
  telling(
    {
      method: 'POST',
      path: `${pathOf(courseId)}/${handInId}/review`,
      body,
      shape: HandInForReview,
    },
    'course_not_published',
    'not_published',
  );

/** Gives it to one more learner to review. Whom, the LMS picks. */
export const giveHandIn = ({
  courseId,
  handInId,
}: HandInParams): Promise<ApiResult<HandInForReview>> =>
  callAdminApi({
    method: 'POST',
    path: `${pathOf(courseId)}/${handInId}/peer-reviews`,
    shape: HandInForReview,
  });

/** What a learner said of it counts for nothing from now on. */
export const takeAwayReview = ({
  courseId,
  handInId,
  reviewId,
}: PeerReviewParams): Promise<ApiResult<HandInForReview>> =>
  callAdminApi({
    method: 'POST',
    path: `${pathOf(courseId)}/${handInId}/peer-reviews/${reviewId}/take-away`,
    shape: HandInForReview,
  });
