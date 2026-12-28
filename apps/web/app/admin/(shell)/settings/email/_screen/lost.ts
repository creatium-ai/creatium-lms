import type { MailAction, MailFailure } from './change';

/** What is known of an action whose answer was lost. A test stores nothing, but its email may be out. */
export const lost = (what: MailAction['do']): MailFailure =>
  what === 'test' ? { kind: 'test_unreachable' } : { kind: 'unreachable' };
