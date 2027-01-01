import { z } from 'zod';
import { canBeSeen, NOT_SEEN } from '../seen-name.js';

const LINE_BREAKS = new Set([0x09, 0x0a, 0x0d]);

// A NUL cannot be stored, and other control characters have no place in a text.
function hasControl(value: string, allowLineBreaks: boolean): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    const control = code < 0x20 || code === 0x7f;
    if (control && !(allowLineBreaks && LINE_BREAKS.has(code))) {
      return true;
    }
  }
  return false;
}

export const oneLine = (value: string): boolean => !hasControl(value, false);
/** Tabs and line breaks may stay. */
export const manyLines = (value: string): boolean => !hasControl(value, true);
/** A text that was pasted, without the marks nobody sees and nothing may hold. */
export const withoutControl = (value: string): string =>
  manyLines(value) ? value : [...value].filter(manyLines).join('');
export const NO_CONTROL = 'Control characters are not allowed';

/** One line of words, up to this long. */
export const lineUpTo = (max: number) =>
  z.string().trim().min(1).max(max).refine(oneLine, NO_CONTROL);

/** What someone writes at length: a task, the work handed in for it, or a comment on that. */
export const WorkText = z.string().trim().min(1).max(5000).refine(manyLines, NO_CONTROL);
/** The same, where somebody else has to read it. */
export const SeenText = WorkText.refine(canBeSeen, NOT_SEEN);
