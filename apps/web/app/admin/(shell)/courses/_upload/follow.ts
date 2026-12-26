import { watchQuiet } from '../_package/quiet';
import type { Sent } from './amounts';
import { createPace } from './pace';

export interface Moving {
  sent: Sent;
  secondsLeft: number | null;
  /** Nothing has left for so long that the connection may be gone. */
  isStalled: boolean;
}

export interface FollowOptions {
  totalBytes: number;
  now: () => number;
  onMove: (moving: Moving) => void;
  /** Every byte has left. What the LMS does with them now takes as long as it takes. */
  onAllSent: () => void;
}

/** After this long without a byte, the time left is not known any more. */
const SPEED_KNOWN_S = 20;

/** Turns the bytes of one file that have left into what the page shows. */
export function follow({ totalBytes, now, onMove, onAllSent }: FollowOptions) {
  const pace = createPace();
  let sentBytes = 0;
  const allSent = () => sentBytes >= totalBytes;
  const tell = (secondsLeft: number | null, isStalled: boolean) =>
    onMove({ sent: { sentBytes, totalBytes }, secondsLeft, isStalled });
  const quiet = watchQuiet(({ seconds, isStalled }) => {
    // The speed of before says nothing about how long the rest takes now.
    if (seconds >= SPEED_KNOWN_S) {
      tell(null, isStalled);
    }
  });
  const onSent = (bytes: number): void => {
    sentBytes = bytes;
    if (allSent()) {
      quiet.stop();
      onAllSent();
      return;
    }
    quiet.moved();
    tell(pace.secondsLeft(now(), sentBytes, totalBytes), false);
  };
  return { onSent, allSent, stop: quiet.stop };
}
