import type { CollectionContent, EntryFieldType } from '@open-lms/contracts';

export const COLLECTION_COPY = {
  add: 'Add an entry',
  addTitle: 'New entry',
  changeTitle: 'Change your entry',
  save: 'Save',
  saving: 'Saving',
  cancel: 'Cancel',
  change: 'Change',
  remove: 'Remove',
  removing: 'Removing',
  askRemove: 'Remove this entry?',
  askRemoveText: 'It leaves the list for everyone. You cannot bring it back.',
  search: 'Search entries',
  more: 'Show more',
  loading: 'Loading entries',
  none: 'No entries yet',
  notFound: 'No entry matches your search',
  waiting: 'Waiting for approval',
  you: 'You',
  noName: 'Name not given',
  optional: 'optional',
  choose: 'Choose one',
  onlyAuthors: 'Only you and the people who run this course see what you add.',
  approved: 'What you add appears once it is approved.',
  saved: 'Your entry is saved.',
  removed: 'Your entry is removed.',
  again: 'Try again',
} as const;

export const TROUBLE = {
  failed: 'Not saved. What you typed is still here. Try again.',
  changed: 'Something here changed just now, so nothing was saved. Look at it and try again.',
  unread: 'The entries could not be loaded.',
  notRemoved: 'Your entry was not removed. Try again.',
} as const;
export type FormTrouble = 'failed' | 'changed';

export const EXAMPLE: Readonly<Record<EntryFieldType, string>> = {
  short_text: 'Write a few words',
  long_text: 'Write as much as you need',
  number: '0',
  date: '',
  link: 'https://',
  choice: COLLECTION_COPY.choose,
};

export const WRONG: Readonly<Record<EntryFieldType, string>> = {
  short_text: 'Write something here, in one line.',
  long_text: 'Write something here.',
  number: 'Write a number, such as 12 or 3.5.',
  date: 'Choose a date.',
  link: 'Give a full address, such as https://example.com.',
  choice: 'Choose one.',
};

const entries = (count: number): string => (count === 1 ? '1 entry' : `${count} entries`);

/** How far somebody is, in one line. */
export function progressText(counted: number, { entriesNeeded }: CollectionContent): string {
  return counted >= entriesNeeded
    ? `You added ${entries(counted)}. This lesson is done.`
    : `${counted} of ${entries(entriesNeeded)} added`;
}

/** Who reads what is added, where that is not simply everyone at once. */
export function readersText({ seenBy, approval }: CollectionContent): string | null {
  if (seenBy === 'authors') {
    return COLLECTION_COPY.onlyAuthors;
  }
  return approval ? COLLECTION_COPY.approved : null;
}
