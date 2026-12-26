/** What a sender asks for, and what they saw there. Without `was` it is written as sent. */
export interface SeenChange<T> {
  at: T;
  was?: T;
}

/** Asking for what is there already is a retry, whatever the sender last saw. */
export const movedSince = <T>(
  same: (one: T, other: T) => boolean,
  current: T,
  { at, was }: SeenChange<T>,
): boolean => was !== undefined && !same(at, current) && !same(was, current);
