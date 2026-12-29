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

type Text = string | null;

/** Spaces around a text are not kept, and an empty one is none. */
const sameText = (one: Text, other: Text): boolean =>
  (one?.trim() || null) === (other?.trim() || null);

/**
 * The fields that someone else changed since the sender saw them. One that is not sent, or without
 * what was seen there, is not compared.
 */
export const movedFields = <Field extends string>(
  now: Record<NoInfer<Field>, Text>,
  asked: Partial<Record<NoInfer<Field>, Text>>,
  was: Partial<Record<Field, Text>> = {},
): Field[] =>
  (Object.keys(was) as Field[]).filter((field) => {
    const at = asked[field];
    return at !== undefined && movedSince<Text>(sameText, now[field], { at, was: was[field] });
  });
