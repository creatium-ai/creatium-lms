import { oneSpelling } from '@open-lms/contracts';

/** The API's rule: neither capital letters nor the spaces around a name make another category. */
export const sameCategory = (a: string, b: string): boolean =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

/** Whether two look the same on the page, whatever the letter case. */
export const looksTheSame = (a: string, b: string): boolean =>
  sameCategory(oneSpelling(a), oneSpelling(b));

/** The one of those in use that is spelled as typed, or in the spelling a new name gets. */
export const exactlyIn = (names: readonly string[], typed: string): string | undefined =>
  names.find((name) => sameCategory(name, typed)) ??
  names.find((name) => sameCategory(name, oneSpelling(typed)));

/**
 * The one of those in use that a typed name stands for. A company can have two from before that look
 * the same, so the one spelled as typed comes first.
 */
export const inUseAs = (names: readonly string[], typed: string): string | undefined =>
  exactlyIn(names, typed) ?? names.find((name) => looksTheSame(name, typed));
