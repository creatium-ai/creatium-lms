import type { AuditEvent } from '@open-lms/contracts';

/** What a person did to the way they sign in, said before "their own account". */
const OWN_SIGN_IN_DID: Readonly<Record<string, string>> = {
  'person.password_created': 'created a password for',
  'person.password_changed': 'changed the password of',
  'person.two_step_on': 'turned on two-step sign-in for',
  'person.two_step_off': 'turned off two-step sign-in for',
  'person.google_linked': 'connected a Google account to',
  'person.google_unlinked': 'disconnected a Google account from',
  'person.account_disconnected': 'disconnected an account of',
};

/** The link that lets a calendar app read the person's due dates. */
const CALENDAR_LINK_DID: Readonly<Record<string, string>> = {
  'person.calendar_link_made': 'made a calendar link for',
  'person.calendar_link_renewed': 'replaced the calendar link of',
  'person.calendar_link_ended': 'turned off the calendar link of',
};

/** Whether anyone may see a badge they have. The record names the badge beside it. */
const BADGE_PAGE_DID: Readonly<Record<string, string>> = {
  'badge.page_opened': 'made a badge public on',
  'badge.page_closed': 'took a badge off its public page on',
};

/** Which emails and alerts the person gets. */
const NOTICE_CHOICE_DID: Readonly<Record<string, string>> = {
  'person.notice_choice_changed': 'changed the emails and alerts of',
};

/** All of what a person does to their own account with a word of its own. */
export const OWN_ACCOUNT_DID: Readonly<Record<string, string>> = {
  ...OWN_SIGN_IN_DID,
  ...CALENDAR_LINK_DID,
  ...BADGE_PAGE_DID,
  ...NOTICE_CHOICE_DID,
};

/** What a person does to themselves, the first two also an admin to them. */
const OWN_CHANGES: ReadonlySet<string> = new Set([
  'person.updated',
  'person.data_exported',
  ...Object.keys(OWN_ACCOUNT_DID),
]);

export const changedThemselves = ({ action, actor, subject }: AuditEvent): boolean =>
  OWN_CHANGES.has(action) && actor?.type === 'person' && actor.id === subject.id;
