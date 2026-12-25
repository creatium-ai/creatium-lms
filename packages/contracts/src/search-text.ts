import { z } from 'zod';

const CONTROL_CHARACTER = /\p{Cc}/u;

/**
 * What someone types to search a list. The database cannot store a NUL, and nobody means a line
 * break in a search. The rule is not a pattern in the API's document or in what an AI assistant is
 * told about a tool: not every language can read `\p{Cc}`, and one that can't refuses the tool.
 */
export const searchText = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .refine((text) => !CONTROL_CHARACTER.test(text), 'Control characters are not allowed');
