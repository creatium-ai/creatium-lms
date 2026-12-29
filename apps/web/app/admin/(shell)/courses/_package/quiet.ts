const TICK_S = 5;
const LEAST_S = 60;
const MOST_S = 300;
const TIMES_LONGEST = 4;

export interface Quiet {
  seconds: number;
  /** Longer than this line needs between two lumps of bytes. */
  isStalled: boolean;
}

/**
 * Tells every five seconds how long nothing has moved. On a slow line a browser hears of its bytes
 * in lumps, a minute or more apart, so a stall is a silence much longer than those before it.
 * The ticks are counted and not the clock: after a laptop slept, or in a tab at the back, they
 * come late, and the time in between says nothing about the line.
 */
export function watchQuiet(onQuiet: (quiet: Quiet) => void) {
  let timer: ReturnType<typeof setInterval> | undefined;
  let seconds = 0;
  let longest = 0;
  const stop = () => clearInterval(timer);
  const tick = () => {
    seconds += TICK_S;
    const enough = Math.min(MOST_S, Math.max(LEAST_S, longest * TIMES_LONGEST));
    onQuiet({ seconds, isStalled: seconds >= enough });
  };
  return {
    stop,
    moved: () => {
      stop();
      longest = Math.max(longest, seconds);
      seconds = 0;
      timer = setInterval(tick, TICK_S * 1000);
    },
  };
}
