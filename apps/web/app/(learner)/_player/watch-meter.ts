import { joinStretches, type Stretch } from '@open-lms/contracts';

/**
 * Counts how long a video has really been played. The count goes up only while the position
 * moves forward no faster than the clock allows, so a seek, a pause or a sleeping laptop adds
 * nothing. The server checks the total against its own clock as well; this is what it is told.
 * It keeps which parts were played too: a part played again takes time and shows nothing new.
 */

export interface PlaySample {
  /** The video's position, in seconds. */
  position: number;
  /** The playback speed in force now; 1 is normal. */
  rate: number;
  /** The wall clock, in milliseconds. */
  now: number;
}

export interface WatchMeter {
  /** Play time of the whole attempt so far, in seconds. */
  total(): number;
  /** The parts of the video this player has shown, in order and each once. */
  seen(): Stretch[];
  /** The video is playing and is at this position now. */
  sample(sample: PlaySample): void;
  /** The video stopped moving: count up to `sample` if given, then wait for the next start. */
  rest(sample?: PlaySample): void;
  /** The video is over. There is nothing to see from here to the length the author gave. */
  ended(sample: PlaySample, lengthSeconds: number): void;
  /** Another video took its place: its parts are gone, and the time played stays. */
  anotherVideo(): void;
  /** Takes the server's total when it is ahead, such as after playing on another device. */
  adopt(serverTotal: number): void;
}

// A sample can land a little late; more than this ahead of the clock was a jump, not play.
const SLACK_SECONDS = 1.5;
const MAX_SECONDS = 86_400;
const MILLISECONDS = 1000;

function played(from: PlaySample, to: PlaySample): number {
  const moved = to.position - from.position;
  const allowed = ((to.now - from.now) / MILLISECONDS) * from.rate + SLACK_SECONDS;
  // Faster than normal earns the real time it took, never the video time it covered.
  return moved > 0 && moved <= allowed ? moved / Math.max(1, from.rate) : 0;
}

export function createWatchMeter(startTotal: number): WatchMeter {
  let total = Math.min(MAX_SECONDS, Math.max(0, startTotal));
  let last: PlaySample | null = null;
  let seen: Stretch[] = [];
  const show = (from: number, to: number): void => {
    seen = joinStretches([...seen, [from, to]], MAX_SECONDS);
  };
  const sample = (next: PlaySample): void => {
    const counted = last === null ? 0 : played(last, next);
    if (last !== null && counted > 0) {
      total = Math.min(MAX_SECONDS, total + counted);
      show(last.position, next.position);
    }
    last = next;
  };
  const rest = (next?: PlaySample): void => {
    if (next !== undefined) {
      sample(next);
    }
    last = null;
  };
  return {
    total: () => total,
    seen: () => seen,
    sample,
    rest,
    ended(next, lengthSeconds) {
      rest(next);
      show(next.position, lengthSeconds);
    },
    anotherVideo() {
      rest();
      seen = [];
    },
    adopt(serverTotal) {
      total = Math.min(MAX_SECONDS, Math.max(total, serverTotal));
    },
  };
}
