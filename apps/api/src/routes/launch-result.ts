import { LaunchParams, LaunchResultBody, LaunchResultResponse } from '@open-lms/contracts';
import { recordLaunchResult, type Database } from '@open-lms/db';
import { type Api } from '../http/route.js';
import { afterLearning, giveNextIn } from '../next-courses/give.js';
import { coachNoteOf } from '../modules/coach-memory/coach-note.js';
import { isFrom, type CoachOrigins } from '../modules/coach-memory/origins.js';
import { toAttemptProgress } from './course-shapes.js';
import { REFUSED } from './learning-refusals.js';

const noteOn = (body: LaunchResultBody, coachOrigins: CoachOrigins) => ({
  note: coachNoteOf(body),
  mayNote: (address: string) => isFrom(coachOrigins, address),
});

export function registerLaunchResultRoute(api: Api, db: () => Database, own: CoachOrigins): void {
  /**
   * The session of my launch of a coach or roleplay is over. It completes the course and keeps
   * the score as practice: it came through a browser, so it never changes a skill level.
   * Where coach memory is on, the score and skills are also a note for my next session.
   */
  api.route({
    method: 'post',
    path: '/me/launches/:launchId/result',
    access: 'signed-in',
    params: LaunchParams,
    body: LaunchResultBody,
    response: LaunchResultResponse,
    errors: ['not_found', 'not_enrolled', 'course_not_published', 'access_ended'],
    handler: async ({ principal, params, body, log }) => {
      const result = await recordLaunchResult(db(), {
        organisationId: principal.organisationId,
        userId: principal.id,
        launchId: params.launchId,
        onlyCourse: principal.onlyCourse,
        score: body.score,
        ...noteOn(body, own),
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
      await afterLearning(log, attempt.events, giveNextIn(db()));
      return {
        attempt: toAttemptProgress(attempt),
        score,
        recordedAt: recordedAt.toISOString(),
      };
    },
  });
}
