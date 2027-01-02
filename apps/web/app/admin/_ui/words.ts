import type { AppLanguage } from '@open-lms/contracts';
import type { Words } from '../../_language/texts';
import type { AdminStateKind } from '../_guard/decide';
import { MESSAGE_COPY } from './message-copy';
import { MESSAGE_ES } from './message-copy.es';
import { STATE_COPY } from './state-copy';
import { STATES_ES, type StateText } from './state-copy.es';

export const MESSAGE_WORDS: Words<typeof MESSAGE_COPY> = { en: MESSAGE_COPY, es: MESSAGE_ES };

/** Why the admin area cannot be shown, in every language. */
export const STATE_WORDS: Readonly<
  Record<AppLanguage, Readonly<Record<AdminStateKind, StateText>>>
> = { en: STATE_COPY, es: STATES_ES };
