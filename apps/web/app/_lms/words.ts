import type { Words } from '../_language/texts';
import { CHOOSE_COPY, ROLE_COPY } from './copy';
import { CHOOSE_ES, ROLES_ES } from './copy.es';

export const CHOOSE_WORDS: Words<typeof CHOOSE_COPY> = { en: CHOOSE_COPY, es: CHOOSE_ES };
export const ROLE_WORDS: Words<typeof ROLE_COPY> = { en: ROLE_COPY, es: ROLES_ES };
