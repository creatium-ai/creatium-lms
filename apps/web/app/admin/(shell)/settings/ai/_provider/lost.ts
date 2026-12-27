import type { AiProviderAction, AiProviderFailure } from './change';

/** What is known of an action whose answer was lost. A check stores nothing. */
export const lost = (what: AiProviderAction['do']): AiProviderFailure =>
  what === 'check' ? { kind: 'failed' } : { kind: 'unreachable' };
