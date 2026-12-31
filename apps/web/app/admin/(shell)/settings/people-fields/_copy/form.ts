import { OWN_FIELD_LIMITS, type OwnFieldKind } from '@open-lms/contracts';

export const ADD = { title: 'Add a field', submit: 'Add field', busy: 'Adding' } as const;
export const CANCEL = 'Cancel';
export const FOR_NOW = 'You cannot change or delete a field on this page yet, so check it first.';

export const NAME = 'Name';
export const KIND = 'What it holds';
export const KINDS: readonly { value: OwnFieldKind; label: string }[] = [
  { value: 'text', label: 'Text' },
  { value: 'number', label: 'Number' },
  { value: 'date', label: 'Date' },
  { value: 'choice', label: 'List' },
];
const STAYS = 'This cannot be changed later.';
export const KIND_HINTS: Readonly<Record<OwnFieldKind, string>> = {
  text: `Words or codes. Use it for an employee number too: as a number, 00123 becomes 123. ${STAYS}`,
  number: `A number that is counted or measured, such as weekly hours. ${STAYS}`,
  date: `A day, such as a start date. ${STAYS}`,
  choice: `One of the choices you give. ${STAYS}`,
};

export const UNIQUE = {
  label: 'No two people can have the same one',
  description: 'For an employee number, for example.',
} as const;
export const MANAGERS_SEE = {
  label: 'Managers and auditors see it',
  description:
    'They cannot change it. People get everything that is kept about them when they download their data.',
} as const;

export const CHOICES = 'Choices';
export const ADD_CHOICE = 'Add a choice';
export const CHOICE_MENU = { up: 'Move up', down: 'Move down', remove: 'Remove' } as const;
export const choiceLabel = (place: number): string => `Choice ${place}`;
export const actionsFor = (name: string): string => `Actions for ${name}`;
export const isNowAt = (name: string, place: number, of: number): string =>
  `${name} is now ${place} of ${of}.`;
export const LIST_FULL = `A list can have up to ${OWN_FIELD_LIMITS.options} choices.`;

export const PASTE = {
  open: 'Paste a list',
  label: 'One choice on each line',
  add: 'Add these',
  close: 'Close',
} as const;

/** How many lines of a pasted list became choices, and why the others did not. */
export function pastedText(added: number, twice: number, tooMany: number): string {
  const were = (count: number): string => (count === 1 ? '1 was' : `${count} were`);
  return [
    added === 1 ? '1 choice was added.' : `${added} choices were added.`,
    ...(twice > 0 ? [`${were(twice)} in the list already.`] : []),
    ...(tooMany > 0 ? [`${were(tooMany)} left out. ${LIST_FULL}`] : []),
  ].join(' ');
}

export const WRONG = {
  noName: 'Give it a name.',
  taken: 'You already have a field with this name.',
  reserved: 'The LMS already has this. Give the field another name.',
  unseen: 'This has characters that cannot be seen. Type it again.',
  noChoice: 'Add at least one choice.',
  tooLong: `Use up to ${OWN_FIELD_LIMITS.optionName} characters.`,
  twice: 'This choice is in the list already.',
} as const;
