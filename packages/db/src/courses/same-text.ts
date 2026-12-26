/**
 * What a name is compared by. Letter case, the number and kind of spaces, and how an accent is
 * stored tell no two apart: people do not see them either.
 */
export const sameText = (text: string): string =>
  text.normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase();
