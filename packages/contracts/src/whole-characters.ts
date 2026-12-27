// An emoji is two parts in a text, and a cut between them leaves one that is no character.
const HALF_A_CHARACTER = /\p{Cs}/u;
const FIRST_HALF_AT_THE_END = /[\uD800-\uDBFF]$/;

/**
 * For a text that is stored. Postgres refuses half a character in JSON, as in the details of an
 * audit record, and anywhere else a mark for a character that is not known is stored in its place.
 */
export const wholeCharacters = (text: string): boolean => !HALF_A_CHARACTER.test(text);
export const NO_HALF_CHARACTER = 'A character is cut in half';

/** The start of a text, never cut through the middle of a character. */
export const cutText = (text: string, most: number): string =>
  text.length > most ? text.slice(0, most).replace(FIRST_HALF_AT_THE_END, '') : text;
