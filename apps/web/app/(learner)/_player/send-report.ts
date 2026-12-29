import type { AttemptProgress, LaunchResponse } from '@open-lms/contracts';
import type { ClientResult } from '../_client/learner-api';
import type { LessonCalls } from '../_course/calls';
import type { ReportFigures } from './report-figures';

const BAD_REQUEST = 400;
// A remounted session can keep its launch ID. A page reload obtains a fresh one.
let lastSequence = 0;

/**
 * Sends the reports of one launch. During an update, retry a refusal without the sequence before
 * discarding the watched ranges. An API too old for ranges gets every later report without them.
 */
export function reportSender(
  { launchId, attempt, supportsReportSequence }: LaunchResponse,
  { sendProgress }: Pick<LessonCalls, 'sendProgress'>,
) {
  let knowsSeen = true;
  const post = async (report: ReportFigures, reportSequence: number | undefined) => {
    const body = { launchId, ...report };
    if (reportSequence !== undefined) {
      const result = await sendProgress(attempt.attemptId, { ...body, reportSequence });
      if (result.ok || result.failure.status !== BAD_REQUEST) {
        return result;
      }
    }
    return sendProgress(attempt.attemptId, body);
  };
  return async ({ seen, ...figures }: ReportFigures): Promise<ClientResult<AttemptProgress>> => {
    const reportSequence = supportsReportSequence ? ++lastSequence : undefined;
    if (!knowsSeen || seen === undefined) {
      return post(figures, reportSequence);
    }
    const result = await post({ ...figures, seen }, reportSequence);
    if (result.ok || result.failure.status !== BAD_REQUEST) {
      return result;
    }
    knowsSeen = false;
    return post(figures, reportSequence);
  };
}
