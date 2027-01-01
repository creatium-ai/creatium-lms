import type { AuditEvent } from '@open-lms/contracts';

/** What a person did to the way they sign in, said before "their own account". */
export const OWN_SIGN_IN_DID: Readonly<Record<string, string>> = {
  'person.password_created': 'created a password for',
  'person.password_changed': 'changed the password of',
  'person.two_step_on': 'turned on two-step sign-in for',
  'person.two_step_off': 'turned off two-step sign-in for',
  'person.google_linked': 'connected a Google account to',
  'person.google_unlinked': 'disconnected a Google account from',
  'person.account_disconnected': 'disconnected an account of',
};

/** The link that lets a calendar app read the person's due dates. */
export const CALENDAR_LINK_DID: Readonly<Record<string, string>> = {
  'person.calendar_link_made': 'made a calendar link for',
  'person.calendar_link_renewed': 'replaced the calendar link of',
  'person.calendar_link_ended': 'turned off the calendar link of',
};

/** Which emails and alerts the person gets. */
export const NOTICE_CHOICE_DID: Readonly<Record<string, string>> = {
  'person.notice_choice_changed': 'changed the emails and alerts of',
};

/** What a person does to themselves, the first two also an admin to them. */
const OWN_CHANGES: ReadonlySet<string> = new Set([
  'person.updated',
  'person.data_exported',
  ...Object.keys(OWN_SIGN_IN_DID),
  ...Object.keys(CALENDAR_LINK_DID),
  ...Object.keys(NOTICE_CHOICE_DID),
]);

export const changedThemselves = ({ action, actor, subject }: AuditEvent): boolean =>
  OWN_CHANGES.has(action) && actor?.type === 'person' && actor.id === subject.id;
