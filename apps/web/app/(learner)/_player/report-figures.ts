import type { AttemptProgress, ProgressReportBody } from '@open-lms/contracts';

/** What a report says; the session adds which launch it comes from. */
export type ReportFigures = Omit<ProgressReportBody, 'launchId' | 'reportSequence'>;

export interface PlayerReading {
  positionSeconds: number;
  /** The play-time count: the whole attempt so far. */
  watchedSeconds: number;
  /** The parts of the video shown since the launch. */
  seen?: ReportFigures['seen'];
  /** The uploaded file they are parts of. */
  videoId?: ReportFigures['videoId'];
  playing: boolean;
  /** False while the tab is in the background. */
  visible: boolean;
}

const MAX_SECONDS = 86_400;

export const clamp = (seconds: number): number => Math.min(MAX_SECONDS, Math.max(0, seconds));

export const figuresOf = (reading: PlayerReading): ReportFigures => ({
  positionSeconds: clamp(reading.positionSeconds),
  watchedSeconds: clamp(reading.watchedSeconds),
  seen: reading.seen,
  videoId: reading.videoId,
});

/** Whether two reports say the same. */
export const same = (a: ReportFigures, b: ReportFigures | null): boolean =>
  JSON.stringify(a) === JSON.stringify(b);

/** The word to keep of two: an older answer can come late. */
export function furtherAlong(held: AttemptProgress, answer: AttemptProgress): AttemptProgress {
  if (held.completedAt !== null) {
    return held;
  }
  const ahead = answer.completedAt !== null || answer.timeSpentSeconds >= held.timeSpentSeconds;
  return ahead ? answer : held;
}

const BACKOFF_SECONDS = [2, 4, 8, 16, 30];
const JITTER_SHARE = 0.25;

/** How long to wait after so many failures in a row. `jitter`, 0 to 1, spreads the tries out. */
export function retrySeconds(failures: number, jitter: number): number {
  const step = Math.min(failures, BACKOFF_SECONDS.length) - 1;
  return (BACKOFF_SECONDS[step] ?? 0) * (1 + JITTER_SHARE * jitter);
}
