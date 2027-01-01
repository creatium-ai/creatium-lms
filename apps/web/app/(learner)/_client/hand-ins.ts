import { MyHandIns, type HandInWorkBody, type SendPeerReviewBody } from '@open-lms/contracts';
import { callLearnerApi, type ClientResult } from './learner-api';

const pathOf = (attemptId: string): string => `/me/attempts/${attemptId}/hand-ins`;

export const readHandIns = (attemptId: string): Promise<ClientResult<MyHandIns>> =>
  callLearnerApi({ method: 'GET', path: pathOf(attemptId), shape: MyHandIns });

export const sendHandIn = (
  attemptId: string,
  body: HandInWorkBody,
): Promise<ClientResult<MyHandIns>> =>
  callLearnerApi({ method: 'POST', path: pathOf(attemptId), body, shape: MyHandIns });

const reviewsOf = (attemptId: string): string => `/me/attempts/${attemptId}/peer-reviews`;

/** The work of somebody else to review: the next one, or the one they have. */
export const takePeerWork = (attemptId: string): Promise<ClientResult<MyHandIns>> =>
  callLearnerApi({ method: 'POST', path: reviewsOf(attemptId), shape: MyHandIns });

export const sendPeerReview = (
  attemptId: string,
  reviewId: string,
  body: SendPeerReviewBody,
): Promise<ClientResult<MyHandIns>> =>
  callLearnerApi({
    method: 'POST',
    path: `${reviewsOf(attemptId)}/${reviewId}`,
    body,
    shape: MyHandIns,
  });
