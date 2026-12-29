import { createHash } from 'node:crypto';

/** The same id each time for the same words, so asking twice cannot make two. */
export function sameId(...words: readonly string[]): string {
  const bytes = createHash('sha256').update(words.join(':')).digest();
  // Marked as a version 8 UUID, the version for ids made in a way of one's own.
  bytes[6] = (bytes[6] & 0x0f) | 0x80;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString('hex', 0, 16);
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
}

/**
 * For a uuid that a caller sends, before it is one of the words of an id: in capitals it is the same
 * uuid. Not for other words: a title keeps its letters.
 */
export const inSmallLetters = (sent: string): string => sent.toLowerCase();
