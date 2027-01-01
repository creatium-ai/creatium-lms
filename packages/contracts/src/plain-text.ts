import { z } from 'zod';
import { canBeSeen, NOT_SEEN } from './seen-name.js';
import { NO_HALF_CHARACTER, wholeCharacters } from './whole-characters.js';

const LINE_ENDS = /\r\n?/g;
// Everything but the end of a line and a tab.
const CONTROL = /[^\P{Cc}\n\t]/u;

/** Text over several lines, shown as it is typed. `empty` is said when there is none. */
export const plainText = (most: number, empty: string) =>
  z
    .string()
    .transform((text) => text.replace(LINE_ENDS, '\n').trim())
    .pipe(
      z
        .string()
        .min(1, empty)
        .max(most)
        .refine((text) => !CONTROL.test(text), 'Control characters are not allowed')
        .refine(wholeCharacters, NO_HALF_CHARACTER)
        .refine(canBeSeen, NOT_SEEN),
    );
