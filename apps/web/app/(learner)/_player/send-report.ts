import type { AttemptProgress, LaunchResponse } from '@open-lms/contracts';
import type { ClientResult } from '../_client/learner-api';
import type { LessonCalls } from '../_course/calls';
import type { ReportFigures } from './report-figures';

const BAD_REQUEST = 400;

/**
 * Sends the reports of one launch. An API from before the parts of a video refuses them as a bad
 * request, which happens for a moment while a site is updated. It gets the same report without
 * them, and so does every later one: all play time counts then, as it did before.
 */
export function reportSender(
  { launchId, attempt }: LaunchResponse,
  { sendProgress }: Pick<LessonCalls, 'sendProgress'>,
) {
  let knowsSeen = true;
  const post = (report: ReportFigures) => sendProgress(attempt.attemptId, { launchId, ...report });
  return async ({ seen, ...figures }: ReportFigures): Promise<ClientResult<AttemptProgress>> => {
    if (!knowsSeen || seen === undefined) {
      return post(figures);
    }
    const result = await post({ ...figures, seen });
    if (result.ok || result.failure.status !== BAD_REQUEST) {
      return result;
    }
    knowsSeen = false;
    return post(figures);
  };
}
