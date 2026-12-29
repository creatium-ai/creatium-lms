import type { AttemptProgress, LaunchResponse } from '@open-lms/contracts';
import type { ClientResult } from '../_client/learner-api';
import type { LessonCalls } from '../_course/calls';
import type { ReportFigures } from './report-figures';

const BAD_REQUEST = 400;

/** What an API may be too old to know, the newest first. */
const NEWER = ['videoId', 'seen'] as const;

const without = (report: ReportFigures, left: ReadonlySet<string>): ReportFigures =>
  Object.fromEntries(
    Object.entries(report).filter(([name, value]) => !left.has(name) && value !== undefined),
  ) as ReportFigures;

/**
 * Sends the reports of one launch. An older API refuses what it does not know as a bad request,
 * which happens for a moment while a site is updated. It gets the same report without that, and
 * so does every later one. Without the parts of a video all play time counts, as it did before.
 * Once another file plays, its id is offered each time: without it the report could count for the
 * file before.
 */
export function reportSender(
  { launchId, attempt, playback }: LaunchResponse,
  { sendProgress }: Pick<LessonCalls, 'sendProgress'>,
) {
  const unknown = new Set<string>();
  return async (report: ReportFigures): Promise<ClientResult<AttemptProgress>> => {
    const left = new Set(unknown);
    if (report.videoId !== playback?.videoId) {
      left.delete('videoId');
    }
    for (;;) {
      const figures = without(report, left);
      const result = await sendProgress(attempt.attemptId, { launchId, ...figures });
      const newest = NEWER.find((name) => figures[name] !== undefined);
      if (result.ok || result.failure.status !== BAD_REQUEST || newest === undefined) {
        return result;
      }
      left.add(newest);
      unknown.add(newest);
    }
  };
}
