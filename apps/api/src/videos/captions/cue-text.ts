/**
 * The words of one cue, made safe. Only bold, italics and underlining stay: any other tag is taken
 * out, whatever it is, and what is left of `<`, `>` and `&` is written so that it stays text.
 */

// A tag as WebVTT or SubRip has it, the time inside a karaoke line, or `{\an8}` of SubRip.
const MARK = /<\/?[a-z][^<>]*>|<\d[\d:.]*>|\{\\[^{}]*\}/gi;
const KEPT = /^<\/?[biu]>$/i;
const NAMED: Readonly<Record<string, string>> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&nbsp;': '\u00a0',
  '&lrm;': '\u200e',
  '&rlm;': '\u200f',
};
const ESCAPED: Readonly<Record<string, string>> = { '&': '&amp;', '<': '&lt;', '>': '&gt;' };
// None of them is shown. A line break never gets here.
const CONTROL = /\p{Cc}/gu;

/** Read first and written second, so that neither `&amp;` nor a bare `&` is written twice. */
const asText = (text: string): string =>
  text
    .replace(/&(?:amp|lt|gt|nbsp|lrm|rlm);/g, (name) => NAMED[name] ?? name)
    .replace(/[&<>]/g, (character) => ESCAPED[character] ?? character);

/** One line of a cue as it goes into the file that players get. */
export function safeLine(line: string): string {
  const clean = line.replace(CONTROL, ' ');
  let safe = '';
  let after = 0;
  for (const { 0: mark, index } of clean.matchAll(MARK)) {
    safe += asText(clean.slice(after, index)) + (KEPT.test(mark) ? mark.toLowerCase() : '');
    after = index + mark.length;
  }
  return (safe + asText(clean.slice(after))).trim();
}

/** Whether a line shows anything once its tags are gone. */
export const showsText = (line: string): boolean => line.replace(/<\/?[biu]>/g, '').trim() !== '';
