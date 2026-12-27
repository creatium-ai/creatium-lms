// An emoji is two parts in a text, and a cut between them leaves one that is no character.
const HALF_A_CHARACTER = /\p{Cs}/u;

/**
 * For a text that is stored. Postgres refuses half a character in JSON, as in the details of an
 * audit record, and anywhere else a mark for a character that is not known is stored in its place.
 */
export const wholeCharacters = (text: string): boolean => !HALF_A_CHARACTER.test(text);
export const NO_HALF_CHARACTER = 'A character is cut in half';

/** The text without them, for one that is cut to a length, or that nobody is there to put right. */
export const withoutHalfCharacters = (text: string): string => text.replace(/\p{Cs}/gu, '');
