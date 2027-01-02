import type { Words } from '../../_language/texts';
import { ENTRY_COPY, GOOGLE_COPY } from './copy';
import { ENTRY_ES, GOOGLE_ES } from './copy.es';

/** The texts of the sign-in page, in every language. */
export const ENTRY_WORDS: Words<typeof ENTRY_COPY> = { en: ENTRY_COPY, es: ENTRY_ES };
export const GOOGLE_WORDS: Words<typeof GOOGLE_COPY> = { en: GOOGLE_COPY, es: GOOGLE_ES };
