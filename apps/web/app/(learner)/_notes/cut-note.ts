import { cutText, MAX_NOTE_LENGTH } from '@open-lms/contracts';

const IS_LINE_END = /\n$/;
const IS_SPACE = /^\s+$/;

/** As a reader sees them: an emoji of several parts is one. An older browser knows only its parts. */
const charactersOf = (text: string): string[] =>
  'Segmenter' in Intl
    ? Array.from(new Intl.Segmenter().segment(text), ({ segment }) => segment)
    : Array.from(text);

/** How much of a text goes into one note: to the end of a line, else of a word, else a character. */
function endOfPart(text: string): number {
  let [line, word, whole] = [0, 0, 0];
  for (const character of charactersOf(text.slice(0, 2 * MAX_NOTE_LENGTH))) {
    const end = whole + character.length;
    if (end > MAX_NOTE_LENGTH) {
      break;
    }
    whole = end;
    line = IS_LINE_END.test(character) ? end : line;
    word = IS_SPACE.test(character) ? end : word;
  }
  // A line that ends early would leave most of the note empty.
  const isLong = line >= MAX_NOTE_LENGTH / 2;
  // Letters with thousands of marks on them can be one character that is longer than a note.
  return (isLong && line) || word || whole || cutText(text, MAX_NOTE_LENGTH).length;
}

/** The words that fit in one note, and those after them. Only a blank start is left out. */
export function cutNote(text: string): [part: string, rest: string] {
  if (text.length <= MAX_NOTE_LENGTH) {
    return [text, ''];
  }
  const end = endOfPart(text);
  const part = text.slice(0, end);
  return part.trim() === '' ? cutNote(text.trimStart()) : [part, text.slice(end)];
}
