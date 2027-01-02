import { ContextField } from '@open-lms/contracts';

export interface FieldCopy {
  label: string;
  /** What is sent, in plain words. */
  sends: string;
}

export const FIELD_COPY: Readonly<Record<ContextField, FieldCopy>> = {
  role: { label: 'Job role', sends: 'The name of their job role.' },
  team: { label: 'Teams', sends: 'The names of the teams they are in.' },
  skills: {
    label: 'Skills to work on',
    sends: 'Skills below their target, with the level now and the target.',
  },
  accounts: { label: 'Accounts', sends: 'Companies they work with.' },
  deals: { label: 'Deals', sends: 'Deals they work on.' },
  docs: { label: 'Documents', sends: 'Files and pages they used lately.' },
  tickets: { label: 'Tickets', sends: 'Issues and tickets they take part in.' },
};

/** What the LMS knows itself. */
export const LEARNER_FIELDS: readonly ContextField[] = ['role', 'team', 'skills'];

/** What comes from the accounts a learner connected. Each also needs the learner's yes. */
export const TOOL_FIELDS: readonly ContextField[] = ['accounts', 'deals', 'docs', 'tickets'];

const NO_FIELDS = 'No profile or connected app fields selected';

/** One line on what may be read, such as "May read: job role, teams". */
export function sharedText(allowed: readonly ContextField[]): string {
  const names = ContextField.options
    .filter((field) => allowed.includes(field))
    .map((field) => FIELD_COPY[field].label.toLowerCase());
  return names.length === 0 ? NO_FIELDS : `May read: ${names.join(', ')}`;
}
