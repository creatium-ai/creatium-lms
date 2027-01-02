import type { Words } from '../../_language/texts';
import { JOIN_COPY } from './join-copy';
import { JOIN_ES } from './join-copy.es';

/** What `JoinFromLink` says, in every language. */
export const JOIN_WORDS: Words<typeof JOIN_COPY> = { en: JOIN_COPY, es: JOIN_ES };
