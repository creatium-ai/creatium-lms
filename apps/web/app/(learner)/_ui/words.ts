import type { AppLanguage } from '@open-lms/contracts';
import type { StateText } from '../../admin/_ui/state-copy.es';
import { LEARNER_COPY, type MessageKind } from './state-copy';
import { LEARNER_ES } from './state-copy.es';

/** Why something in the learner area cannot be shown, in every language. */
export const LEARNER_WORDS: Readonly<
  Record<AppLanguage, Readonly<Record<MessageKind, StateText>>>
> = { en: LEARNER_COPY, es: LEARNER_ES };
