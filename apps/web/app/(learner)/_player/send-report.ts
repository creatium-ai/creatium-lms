import type { AttemptProgress, LaunchResponse } from '@open-lms/contracts';
import { sendProgress, type ClientResult } from '../_client/learner-api';
import type { ReportFigures } from './reporter';

const BAD_REQUEST = 400;

/** What an API may be too old to know, the newest first. */
const NEWER = ['videoId', 'seen'] as const;

/**
 * Sends the reports of one launch. An older API refuses what it does not know as a bad request,
 * which happens for a moment while a site is updated. It gets the same report without that, and
 * so does every later one. Without the parts of a video all play time counts, as it did before.
 */
export function reportSender({ launchId, attempt }: LaunchResponse) {
  const unknown = new Set<string>();
  const known = (report: ReportFigures): ReportFigures =>
    Object.fromEntries(
      Object.entries(report).filter(([name, value]) => !unknown.has(name) && value !== undefined),
    ) as ReportFigures;
  return async (report: ReportFigures): Promise<ClientResult<AttemptProgress>> => {
    for (;;) {
      const figures = known(report);
      const result = await sendProgress(attempt.attemptId, { launchId, ...figures });
      const newest = NEWER.find((name) => figures[name] !== undefined);
      if (result.ok || result.failure.status !== BAD_REQUEST || newest === undefined) {
        return result;
      }
      unknown.add(newest);
    }
  };
}
