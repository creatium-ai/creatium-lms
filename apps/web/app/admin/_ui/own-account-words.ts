import type { AuditEvent } from '@open-lms/contracts';

/** What a person did to the way they sign in, said before "their own account". */
export const OWN_SIGN_IN_DID: Readonly<Record<string, string>> = {
  'person.password_created': 'created a password for',
  'person.password_changed': 'changed the password of',
  'person.two_step_on': 'turned on two-step sign-in for',
  'person.two_step_off': 'turned off two-step sign-in for',
  'person.google_linked': 'connected a Google account to',
  'person.google_unlinked': 'disconnected a Google account from',
};

export const changedThemselves = ({ action, actor, subject }: AuditEvent): boolean =>
  (action === 'person.updated' || Object.hasOwn(OWN_SIGN_IN_DID, action)) &&
  actor?.type === 'person' &&
  actor.id === subject.id;
