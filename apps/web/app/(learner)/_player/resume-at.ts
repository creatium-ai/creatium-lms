import type { LaunchResponse } from '@open-lms/contracts';

const NEAR_END_SECONDS = 2;

/** The length the author gave, which the real video may miss by a little. */
export const typedLength = ({ content }: LaunchResponse): number | null =>
  content.kind === 'video' ? content.durationSeconds : null;

/** Where to start playing: where the learner stopped, or the start when that is no use. */
export function resumeAt(launch: LaunchResponse, realDuration: number): number {
  const at = launch.resumePositionSeconds;
  const typed = typedLength(launch);
  const end = Number.isFinite(realDuration) ? realDuration : Infinity;
  // The server stores no position past the typed length, so that value is not a real place.
  const useless = at >= end - NEAR_END_SECONDS || at >= (typed ?? Infinity);
  return launch.attempt.completedAt !== null || useless ? 0 : at;
}
