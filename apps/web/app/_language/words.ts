import { LANGUAGE_COPY } from './copy';
import { LANGUAGE_ES } from './copy.es';
import type { Words } from './texts';

export const LANGUAGE_WORDS: Words<typeof LANGUAGE_COPY> = { en: LANGUAGE_COPY, es: LANGUAGE_ES };
