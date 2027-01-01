import { sameOpening, type DraftOpening } from './opening';

/** What an author sets on a lesson, and all but the first on a module. */
export interface Marked {
  optional?: boolean;
  hidden?: boolean;
  opens?: DraftOpening;
}

export const sameMarks = (one: Marked, other: Marked): boolean =>
  Boolean(one.optional) === Boolean(other.optional) &&
  Boolean(one.hidden) === Boolean(other.hidden) &&
  sameOpening(one.opens, other.opens);

/** Left out while they never were set, as the API keeps what it is not told. */
export function marksOf(now: Marked, was: Marked = {}): Marked {
  const isSet = (mark: keyof Marked): boolean => Boolean(now[mark] || was[mark]);
  return {
    ...(isSet('optional') && { optional: Boolean(now.optional) }),
    ...(isSet('hidden') && { hidden: Boolean(now.hidden) }),
    ...(isSet('opens') && { opens: now.opens ?? null }),
  };
}
