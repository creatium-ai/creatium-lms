import { OWN_FIELD_LIMITS, type OwnField } from '@open-lms/contracts';

export const LEAD =
  'What your company keeps about people besides their name, email, team and role. For admins.';
export const LIST_LABEL = 'Fields for people';
/** What could not be read, in the plural. */
export const ROWS = 'fields';

export const EMPTY = {
  title: 'No fields yet',
  body: 'Add what your company wants to know about people, such as an employee number or a cost center.',
} as const;

export const MENU = {
  change: 'Change',
  up: 'Move up',
  down: 'Move down',
  remove: 'Delete',
} as const;

/** What a field holds, in a few words. */
export function holdsText({ kind, isUnique, options }: OwnField): string {
  switch (kind) {
    case 'choice':
      return `List with ${options.length} ${options.length === 1 ? 'choice' : 'choices'}`;
    case 'text':
      return isUnique ? 'Text, no two the same' : 'Text';
    default:
      return kind === 'date' ? 'Date' : 'Number';
  }
}

export const seenByText = ({ managersSee }: Pick<OwnField, 'managersSee'>): string =>
  managersSee ? 'Managers and auditors see it too' : 'Only admins see it';

export function countText(count: number): string {
  const { fields } = OWN_FIELD_LIMITS;
  const more =
    count < fields
      ? "A person's page shows them in this order."
      : 'You cannot add another one. Delete one you do not need first.';
  return `${count} of ${fields} fields. ${more}`;
}

export const addedText = (name: string): string => `${name} was added.`;
