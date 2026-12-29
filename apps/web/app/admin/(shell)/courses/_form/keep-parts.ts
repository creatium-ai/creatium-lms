/** A field both changed: the form keeps what was typed, and says what the other one saved. */
export interface Clash {
  label: string;
  theirs: string;
}

export interface Kept<T> {
  values: T;
  clashes: Clash[];
}

/** Values that are one thing on the form, so they are taken from one of the two together. */
export interface Part<T> {
  label: string;
  fields: readonly (keyof T)[];
  say: (values: T) => string;
  /** Whether both come to the same once saved. Left out, the fields have to be alike as typed. */
  isSame?: (one: T, other: T) => boolean;
}
type Compared<T> = Pick<Part<T>, 'fields' | 'isSame'>;

export const differs = <T>(one: T, other: T, fields: readonly (keyof T)[]): boolean =>
  fields.some((field) => one[field] !== other[field]);

export const taken = <T>(from: T, fields: readonly (keyof T)[]): Partial<T> =>
  Object.fromEntries(fields.map((field) => [field, from[field]])) as Partial<T>;

const isOther = <T>(one: T, other: T, { fields, isSame }: Compared<T>): boolean =>
  isSame ? !isSame(one, other) : differs(one, other, fields);

/** Whether it is not what it was, in any of the ways it may have been. */
export const isChanged = <T>(before: readonly T[], value: T, part: Compared<T>): boolean =>
  before.some((one) => isOther(one, value, part));

/** The thing before mine: as it opened, and as each save without an answer may have left it. */
interface Before<T> {
  was: T;
  unanswered: readonly T[];
}

/** They changed it too. What a save of my own may have stored is no change of theirs. */
function isClash<T>({ was, unanswered }: Before<T>, typed: T, now: T, part: Part<T>): boolean {
  const isMine = unanswered.some((one) => !isOther(one, now, part));
  return !isMine && isChanged([was, ...unanswered], now, part) && isOther(typed, now, part);
}

function keepPart<T>(before: Before<T>, typed: T, now: T, part: Part<T>): Kept<T> {
  if (!isChanged([before.was, ...before.unanswered], typed, part)) {
    return { values: now, clashes: [] };
  }
  return {
    values: { ...now, ...taken(typed, part.fields) },
    clashes: isClash(before, typed, now, part)
      ? [{ label: part.label, theirs: part.say(now) }]
      : [],
  };
}

/**
 * What was typed over `was`, put on what is there `now`, part by part. Each `unanswered` save may
 * have been stored, so an old value put back after one was typed as well.
 */
export const keepParts = <T>(
  was: T,
  typed: T,
  now: T,
  parts: readonly Part<T>[],
  unanswered: readonly T[] = [],
): Kept<T> =>
  parts.reduce<Kept<T>>(
    (kept, part) => {
      const next = keepPart({ was, unanswered }, typed, kept.values, part);
      return { values: next.values, clashes: [...kept.clashes, ...next.clashes] };
    },
    { values: now, clashes: [] },
  );
