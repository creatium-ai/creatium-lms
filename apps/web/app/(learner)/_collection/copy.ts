import type { CollectionContent, EntryFieldType, MyLessonGroups } from '@open-lms/contracts';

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
  private: 'Only you and the people who run this course see it',
  /** For an entry from before its lesson was opened to other groups. */
  ownGroup: 'No other group sees it',
  you: 'You',
  noName: 'Name not given',
  optional: 'optional',
  choose: 'Choose one',
  onlyAuthors: 'Only you and the people who run this course see what you add.',
  noGroup:
    'You have no group here yet, so only you and the people who run this course see what you add.',
  group: 'Group',
  allGroups: 'All groups',
  approved: 'What you add appears once it is approved.',
  done: 'This lesson is done.',
  saved: 'Your entry is saved.',
  removed: 'Your entry is removed.',
  again: 'Try again',
} as const;

export const TROUBLE = {
  failed: 'Not saved. What you typed is still here. Try again.',
  changed: 'Something here changed just now, so nothing was saved. Look at it and try again.',
  gone: 'This entry was removed. What you typed is still here. Save it to add it again.',
  full: 'Not saved. You have as many entries here as one person can add. Remove one first.',
  unread: 'The entries could not be loaded.',
  notRemoved: 'Your entry was not removed. Try again.',
} as const;
export type FormTrouble = 'failed' | 'changed' | 'gone' | 'full';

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

/** How far somebody is, in one line. A lesson stays done, whatever is added or removed later. */
export function progressText(counted: number, needed: number, isDone: boolean): string {
  if (!isDone) {
    return `${Math.min(counted, needed)} of ${entries(needed)} added`;
  }
  return counted === 0
    ? COLLECTION_COPY.done
    : `You added ${entries(counted)}. ${COLLECTION_COPY.done}`;
}

export const yourGroup = (name: string): string => `${name} (your group)`;

/** Names after each other, as they are said. */
const named = (names: readonly string[]): string =>
  names.length < 2
    ? names.join('')
    : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;

/** Which group somebody adds for, and who reads that. */
function groupText({ mode, items }: MyLessonGroups): string {
  const mine = items.filter((group) => group.mine).map(({ name }) => name);
  if (mine.length === 0) {
    return COLLECTION_COPY.noGroup;
  }
  const readers = mode === 'visible' ? 'The other groups can read it.' : 'No other group sees it.';
  return `You add for ${named(mine)}. ${readers}`;
}

/** Who reads what is added, where that is not simply everyone at once. */
export function readersText(
  { seenBy, approval }: CollectionContent,
  groups?: MyLessonGroups,
): string | null {
  if (seenBy === 'authors') {
    return COLLECTION_COPY.onlyAuthors;
  }
  const said = [groups && groupText(groups), approval && COLLECTION_COPY.approved];
  return said.filter(Boolean).join(' ') || null;
}
