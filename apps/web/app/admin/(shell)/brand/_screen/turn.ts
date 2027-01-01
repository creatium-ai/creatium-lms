import type { RefObject } from 'react';

/** What is being sent now. Null: nothing. */
export type Turn = RefObject<Promise<unknown> | null>;

/** Starts once everything sent before it has its answer, so no save overtakes another. */
export async function inTurn<Result>(turn: Turn, job: () => Promise<Result>): Promise<Result> {
  // Another one that waited too can have started first.
  while (turn.current) {
    await turn.current;
  }
  const mine = job().finally(() => {
    turn.current = null;
  });
  turn.current = mine;
  return mine;
}
