import type { ApproveJoinResponse, CompanyRegistration } from '@open-lms/contracts';

export const TITLE = 'Joining by work email';
export const LEAD = 'People with a work email make their own account. They join as learners.';

export const BLOCKED: Readonly<Record<NonNullable<CompanyRegistration['blocked']>, string>> = {
  not_set_up: 'Set up email first. Your company also needs its own web address here.',
  own_sign_in: 'Your people already come in through your own sign-in, so this stays off.',
};

export const FORM = {
  on: 'People can join by themselves',
  domains: 'Email domains',
  placeholder: 'company.com, company.org',
  hint: 'Only domains your company owns: what comes after the @, with a comma between two.',
  invalid: 'Enter your own domains, like company.com. Public ones like gmail.com do not work.',
  missing: 'Add a domain first.',
  tooMany: (most: number) => `Use up to ${most} domains.`,
  approval: 'An admin approves each person',
  approvalKept: 'Stays on with a domain that is not the one of your own work email.',
  save: 'Save',
  saving: 'Saving',
  saved: 'Saved.',
} as const;

export const WAITING = {
  title: 'Waiting for you',
  yes: 'Approve',
  no: 'Decline',
  approve: (email: string) => `Approve ${email}`,
  decline: (email: string) => `Decline ${email}`,
  asked: 'Asked',
  more: (count: number) => `And ${count} more, who asked later.`,
  declined: 'Declined.',
} as const;

const APPROVED_UNSENT = 'Added, but no email went out. Send the invite again from People.';

/** How a yes ended. */
export function approvedText(mail: ApproveJoinResponse['mail']): string {
  if (mail === null) {
    return 'They are in People already, so nothing was sent.';
  }
  return mail === 'sent' ? 'Approved. They get an email.' : APPROVED_UNSENT;
}

/** Beside the closed row. Who waits comes first. */
export function stateText(settings: CompanyRegistration, waiting: number): string {
  if (waiting > 0) {
    return `${waiting} waiting`;
  }
  return settings.enabled ? 'On' : 'Off';
}
