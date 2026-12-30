import type { AttemptProgress, LaunchResponse } from '@open-lms/contracts';
import type { ClientResult } from '../_client/learner-api';
import type { LessonCalls } from '../_course/calls';
import type { ReportFigures } from './report-figures';

const BAD_REQUEST = 400;
// A remounted session can keep its launch ID. A page reload obtains a fresh one.
let lastSequence = 0;

/** What an API may be too old to know, the newest first. */
const NEWER = ['videoId', 'seen'] as const;

const without = (report: ReportFigures, left: ReadonlySet<string>): ReportFigures =>
  Object.fromEntries(
    Object.entries(report).filter(([name, value]) => !left.has(name) && value !== undefined),
  ) as ReportFigures;

/**
 * Sends the reports of one launch. During an update, retry a refusal without the sequence first. An
 * older API refuses what else it does not know as a bad request too. It gets the same report
 * without that, and so does every later one. Without the parts of a video all play time counts, as
 * it did before. Once another file plays, its id is offered each time: without it the report could
 * count for the file before.
 */
export function reportSender(
  { launchId, attempt, playback, supportsReportSequence }: LaunchResponse,
  { sendProgress }: Pick<LessonCalls, 'sendProgress'>,
) {
  const unknown = new Set<string>();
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
  return async (report: ReportFigures): Promise<ClientResult<AttemptProgress>> => {
    const reportSequence = supportsReportSequence ? ++lastSequence : undefined;
    const left = new Set(unknown);
    if (report.videoId !== playback?.videoId) {
      left.delete('videoId');
    }
    for (;;) {
      const figures = without(report, left);
      const result = await post(figures, reportSequence);
      const newest = NEWER.find((name) => figures[name] !== undefined);
      if (result.ok || result.failure.status !== BAD_REQUEST || newest === undefined) {
        return result;
      }
      left.add(newest);
      unknown.add(newest);
    }
  };
}
