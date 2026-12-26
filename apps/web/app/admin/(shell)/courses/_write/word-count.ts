import type { Node } from '@tiptap/pm/model';

/** Some languages have no room between their words. */
const NO_ROOM =
  /[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Thai}\p{sc=Lao}\p{sc=Khmer}\p{sc=Myanmar}]/u;
const A_WORD = /[\p{L}\p{N}]/u;

export function countWords(text: string): number {
  if (NO_ROOM.test(text)) {
    const parts = new Intl.Segmenter(undefined, { granularity: 'word' }).segment(text);
    return [...parts].filter(({ isWordLike }) => isWordLike).length;
  }
  return text.split(/\s+/).filter((word) => A_WORD.test(word)).length;
}

export const wordsBetween = (doc: Node, from = 0, to = doc.content.size): number =>
  countWords(doc.textBetween(from, to, ' ', ' '));
