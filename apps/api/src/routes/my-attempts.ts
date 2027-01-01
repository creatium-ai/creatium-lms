import {
  AttemptParams,
  AttemptProgress,
  joinStretches,
  ProgressReportBody,
  secondsIn,
  type Stretch,
} from '@open-lms/contracts';
import {
  confirmCompletion,
  reportProgress,
  type AddSeen,
  type AttemptResult,
  type Database,
} from '@open-lms/db';
import { type Log } from '../http/request-context.js';
import { type Api } from '../http/route.js';
import { afterLearning, giveNextIn } from '../next-courses/give.js';
import { toAttemptProgress } from './course-shapes.js';
import { REFUSED } from './learning-refusals.js';

// Every route here is about the signed-in person: no person id is ever read from the request.
const ACCESS = 'signed-in';

async function progressOf(db: Database, result: AttemptResult, log: Log): Promise<AttemptProgress> {
  if (result.status !== 'ok') {
    throw REFUSED[result.status]();
  }
  await afterLearning(log, result.attempt.events, giveNextIn(db));
  return toAttemptProgress(result.attempt);
}

/** The parts a report tells of, joined to those before by the rule the player goes by too. */
const adding =
  (seen: Stretch[]): AddSeen =>
  (before, lengthSeconds) => {
    const stretches = joinStretches([...before, ...seen], lengthSeconds);
    return { stretches, seconds: secondsIn(stretches) };
  };

/** How far a person is with what they opened: what the player tells, and what they say. */
export function registerAttempt(api: Api, db: () => Database): void {
  /** The video player's heartbeat. The body can claim play time, never progress or completion. */
  api.route({
    method: 'post',
    path: '/me/attempts/:attemptId/progress',
    access: ACCESS,
    params: AttemptParams,
    body: ProgressReportBody,
    response: AttemptProgress,
    handler: async ({ principal, params, body: { seen, ...body }, log }) =>
      progressOf(
        db(),
        await reportProgress(db(), {
          ...body,
          addSeen: seen && adding(seen),
          organisationId: principal.organisationId,
          userId: principal.id,
          attemptId: params.attemptId,
        }),
        log,
      ),
  });

  /** "I have finished this", for a course whose rule is the learner's confirmation. */
  api.route({
    method: 'post',
    path: '/me/attempts/:attemptId/complete',
    access: ACCESS,
    params: AttemptParams,
    response: AttemptProgress,
    handler: async ({ principal, params, log }) =>
      progressOf(
        db(),
        await confirmCompletion(db(), {
          organisationId: principal.organisationId,
          userId: principal.id,
          attemptId: params.attemptId,
        }),
        log,
      ),
  });
}
