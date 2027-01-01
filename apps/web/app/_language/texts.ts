import type { AppLanguage } from '@open-lms/contracts';

/** The same texts in another language: every one of them, and one with a number takes it too. */
export type Texts<T> = T extends string
  ? string
  : T extends (...given: infer Given) => string
    ? (...given: Given) => string
    : { readonly [Key in keyof T]: Texts<T[Key]> };

/**
 * The texts of one area in every language. The English file says which there are, so a language that
 * misses one does not pass the type check.
 */
export type Words<T> = Readonly<Record<AppLanguage, Texts<T>>>;
