import type * as schema from '../schema.js';

type CourseRecord = typeof schema.courses.$inferSelect;
type AttemptRecord = typeof schema.attempts.$inferSelect;
type VideoSource = Pick<CourseRecord, 'kind' | 'durationSeconds'> & { videoId?: string | null };

/** What a learner sees of a video before opening it. */
export interface VideoBefore {
  uploaded: boolean;
  resumeAtSeconds: number;
}

// So close to the end there is nothing left to carry on with.
const NEAR_END_SECONDS = 2;

/** Where a launch would carry on from, by the launch's own rules: not in a file that was replaced. */
function resumeAtOf(source: VideoSource, attempt: AttemptRecord | null): number {
  if (!attempt || attempt.completedAt) {
    return 0;
  }
  const at = Number(attempt.state.positionSeconds ?? 0);
  const sameFile = (attempt.state.videoId ?? null) === (source.videoId ?? null);
  const end = (source.durationSeconds ?? 0) - NEAR_END_SECONDS;
  // Also false for a place that is no number.
  return sameFile && at > 0 && at < end ? at : 0;
}

/** Only for a video; nothing to spread for any other kind. */
export const videoBeforeOf = (
  source: VideoSource,
  attempt: AttemptRecord | null,
): { video?: VideoBefore } =>
  source.kind === 'video'
    ? { video: { uploaded: Boolean(source.videoId), resumeAtSeconds: resumeAtOf(source, attempt) } }
    : {};
