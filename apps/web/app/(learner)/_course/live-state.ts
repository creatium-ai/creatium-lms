import type { Midway } from './midway';

/** What other pages show of it too, such as "Completed". */
export type StateOf<T> = (now: T) => string;

export interface LiveState<T> {
  /** As the server last drew the page. */
  source: T;
  now: T;
  /** Set once it can no longer be shown. */
  midway: Midway | null;
  /** News came after the page was asked for anew, so the page on its way may not know it. */
  isNewer: boolean;
}

export const drawn = <T>(source: T): LiveState<T> => ({
  source,
  now: source,
  midway: null,
  isNewer: false,
});

/** The pages say something old. The page is asked for anew the moment this becomes true. */
export const hasMoved = <T>({ now, source }: LiveState<T>, stateOf: StateOf<T>): boolean =>
  stateOf(now) !== stateOf(source);

export function withNews<T>(held: LiveState<T>, now: T, stateOf: StateOf<T>): LiveState<T> {
  const isSame = stateOf(now) === stateOf(held.now);
  return { ...held, now, isNewer: isSame ? held.isNewer : hasMoved(held, stateOf) };
}

export const withMidway = <T>(
  held: LiveState<T>,
  midway: Midway,
  stateOf: StateOf<T>,
): LiveState<T> => ({ ...held, midway, isNewer: hasMoved(held, stateOf) });

/**
 * The server has drawn the page anew. Nothing tells whether it did so before or after news that
 * came meanwhile: a finish may be missing, or have been taken back. So the news stays on screen for
 * one more page, asked for now, and that one holds.
 */
export function drawnAnew<T>(held: LiveState<T>, source: T, stateOf: StateOf<T>): LiveState<T> {
  const isInDoubt =
    held.isNewer && (held.midway !== null || hasMoved({ ...held, source }, stateOf));
  return isInDoubt ? { ...held, source, isNewer: false } : drawn(source);
}
