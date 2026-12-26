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
}

export const differs = <T>(one: T, other: T, fields: readonly (keyof T)[]): boolean =>
  fields.some((field) => one[field] !== other[field]);

export const taken = <T>(from: T, fields: readonly (keyof T)[]): Partial<T> =>
  Object.fromEntries(fields.map((field) => [field, from[field]])) as Partial<T>;

function keepPart<T>(was: T, typed: T, now: T, part: Part<T>): Kept<T> {
  const isTyped = differs(was, typed, part.fields);
  const isClash = isTyped && differs(was, now, part.fields) && differs(typed, now, part.fields);
  return {
    values: { ...now, ...(isTyped ? taken(typed, part.fields) : {}) },
    clashes: isClash ? [{ label: part.label, theirs: part.say(now) }] : [],
  };
}

/** What was typed over `was`, put on what is there `now`, part by part. */
export const keepParts = <T>(was: T, typed: T, now: T, parts: readonly Part<T>[]): Kept<T> =>
  parts.reduce<Kept<T>>(
    (kept, part) => {
      const next = keepPart(was, typed, kept.values, part);
      return { values: next.values, clashes: [...kept.clashes, ...next.clashes] };
    },
    { values: now, clashes: [] },
  );
