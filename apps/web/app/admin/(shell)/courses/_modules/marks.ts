import { sameOpening, type DraftOpening } from './opening';

/** What an author sets on a lesson, and all but the first on a module. */
export interface Marked {
  optional?: boolean;
  hidden?: boolean;
  opens?: DraftOpening;
}

/** What is written before a lesson, and after the last one of a module. */
export interface WithText {
  textAbove?: string | null;
  textBelow?: string | null;
}

/** No text and an empty one are the same. */
export const sameText = (one: WithText, other: WithText): boolean =>
  (one.textAbove || null) === (other.textAbove || null) &&
  (one.textBelow || null) === (other.textBelow || null);

export const sameMarks = (one: Marked & WithText, other: Marked & WithText): boolean =>
  sameText(one, other) &&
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

/** The same for what is written around it. Null takes it away. */
export const textsOf = (now: WithText, was: WithText = {}): WithText => ({
  ...((now.textAbove || was.textAbove) && { textAbove: now.textAbove || null }),
  ...((now.textBelow || was.textBelow) && { textBelow: now.textBelow || null }),
});
