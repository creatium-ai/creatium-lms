import { LaunchParams, LaunchResultBody, LaunchResultResponse } from '@open-lms/contracts';
import { recordLaunchResult, type Database } from '@open-lms/db';
import { type Api } from '../http/route.js';
import { toAttemptProgress } from './course-shapes.js';
import { REFUSED } from './learning-refusals.js';

export function registerLaunchResultRoute(api: Api, db: () => Database): void {
  /**
   * The session of my launch of a coach or roleplay is over, which completes the course. A score
   * in the body is not kept: a browser can say anything. The answer holds the score that the
   * coach's or roleplay's own server signed, once it is in.
   */
  api.route({
    method: 'post',
    path: '/me/launches/:launchId/result',
    access: 'signed-in',
    params: LaunchParams,
    body: LaunchResultBody,
    response: LaunchResultResponse,
    errors: ['not_found', 'not_enrolled', 'course_not_published'],
    handler: async ({ principal, params, log }) => {
      const result = await recordLaunchResult(db(), {
        organisationId: principal.organisationId,
        userId: principal.id,
        launchId: params.launchId,
      });
      if (result.status !== 'recorded') {
        throw REFUSED[result.status]();
      }
      const { attempt, courseId, score, recordedAt } = result;
      log({
        level: 'info',
        msg: 'launch result recorded',
        launchId: params.launchId,
        attemptId: attempt.id,
        itemId: courseId,
        organisationId: principal.organisationId,
        scored: score !== null,
      });
      return {
        attempt: toAttemptProgress(attempt),
        score,
        recordedAt: recordedAt.toISOString(),
      };
    },
  });
}
