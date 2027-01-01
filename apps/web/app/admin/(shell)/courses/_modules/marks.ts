/** What is set on a lesson or a module beside its name. */
export interface Marked {
  optional?: boolean;
  hidden?: boolean;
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
  Boolean(one.hidden) === Boolean(other.hidden);

/** Left out while they never were set, as the API keeps what it is not told. */
export const marksOf = (now: Marked, was: Marked | undefined): Marked => ({
  ...((now.optional || was?.optional) && { optional: Boolean(now.optional) }),
  ...((now.hidden || was?.hidden) && { hidden: Boolean(now.hidden) }),
});

/** The same for what is written around it. Null takes it away. */
export const textsOf = (now: WithText, was: WithText = {}): WithText => ({
  ...((now.textAbove || was.textAbove) && { textAbove: now.textAbove || null }),
  ...((now.textBelow || was.textBelow) && { textBelow: now.textBelow || null }),
});
