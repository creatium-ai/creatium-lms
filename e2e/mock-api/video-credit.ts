// What counts of a video, by the rule of the real API (packages/db/src/courses/played-file.ts).
import {
  joinStretches,
  secondsIn,
  type ProgressReportBody,
  type VideoFile,
} from '@open-lms/contracts';
import type { MockAttempt } from './courses.ts';

/** The attempt plays this file from now on. Nothing of the one before it counts in it. */
export function playFile(attempt: MockAttempt, { videoId }: VideoFile): void {
  if (attempt.videoId !== null && attempt.videoId !== videoId) {
    attempt.positionSeconds = 0;
    delete attempt.seen;
    attempt.spentBefore = attempt.timeSpentSeconds;
    attempt.replacedDuring = attempt.launchId;
  }
  attempt.videoId = videoId;
}

/**
 * Whether a report is of the file that the attempt plays. One that does not say so is taken for it,
 * unless its launch has had another file.
 */
export const isOfFile = (attempt: MockAttempt, { videoId }: ProgressReportBody): boolean =>
  videoId === undefined
    ? typeof attempt.replacedDuring !== 'string' || attempt.replacedDuring !== attempt.launchId
    : videoId === attempt.videoId;

const spentOnThis = ({ spentBefore = 0 }: MockAttempt, total: number): number =>
  total - spentBefore;

/** How much of the video was seen. Without the parts, from an older page, all play time counts. */
function seenSoFar(attempt: MockAttempt, { seen }: ProgressReportBody, duration: number): number {
  if (seen === undefined) {
    return Number.POSITIVE_INFINITY;
  }
  const before = attempt.seen ?? [[0, spentOnThis(attempt, attempt.timeSpentSeconds)]];
  attempt.seen = joinStretches([...before, ...seen], duration);
  return secondsIn(attempt.seen);
}

export interface Credit {
  report: ProgressReportBody;
  duration: number;
  /** All the time spent on the attempt, with what this report adds. */
  credited: number;
  /** The course's own file now, or null for a video at an address. */
  file: VideoFile | null;
}

/** What counts of a report: nothing while the player shows a file the course no longer has. */
export function countedOf(attempt: MockAttempt, credit: Credit): number {
  const { report, duration, credited, file } = credit;
  const shown = Math.min(spentOnThis(attempt, credited), seenSoFar(attempt, report, duration));
  return attempt.videoId === (file?.videoId ?? null) ? shown : 0;
}
