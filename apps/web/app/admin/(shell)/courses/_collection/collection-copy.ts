import type { EntriesSeenBy, EntryFieldType, GroupMode } from '@open-lms/contracts';
import { MAX_ENTRY_FIELDS, MAX_FIELD_LABEL, MAX_FIELD_OPTIONS } from '@open-lms/contracts';

export const COLLECTION_COPY = {
  title: 'Title',
  titleExample: 'What learners see',
  about: 'What to add',
  aboutExample: 'Say what belongs in this list',
  form: 'The form',
  fieldExample: 'What to fill in',
  type: 'Kind',
  options: 'Choices',
  optionsHint: 'One on each line.',
  optionsExample: 'First choice\nSecond choice',
  required: 'Has to be filled in',
  addField: 'Add a field',
  full: `A form has up to ${MAX_ENTRY_FIELDS} fields.`,
  removed: 'Removed fields',
  removedNote:
    'What people wrote in them is kept, and nobody sees it. Bring a field back to show it.',
  bringBack: 'Bring back',
  seenBy: 'Who sees the entries',
  /** For a list that only admins and the writers saw until now. */
  staysPrivate: 'Entries added while others could not see them stay private.',
  /** For a list that each group had for itself until now. */
  staysInGroup: 'Entries added while each group was by itself stay with that group.',
  /** For another set of groups than the one they were added for. */
  staysInOldGroup: 'Older entries stay with their old group.',
  groups: 'Groups',
  together: 'Everybody together',
  whichSet: 'Set of groups',
  chooseSet: 'Choose a set of groups',
  setGone: 'This set of groups is gone, so everyone sees only their own entries.',
  approval: 'Approve entries before others see them',
  /** For an author, who does not see what people write. */
  approvedBy: 'An admin approves them.',
  needed: 'The lesson is done after',
  optional: 'Optional',
} as const;

export const TYPE_LABEL: Readonly<Record<EntryFieldType, string>> = {
  short_text: 'Short text',
  long_text: 'Long text',
  number: 'Number',
  date: 'Date',
  link: 'Link',
  choice: 'Choose one',
};

export const SEEN_LABEL: Readonly<Record<EntriesSeenBy, string>> = {
  everyone: 'Everyone in the course',
  authors: 'Only admins and who wrote it',
};

export const GROUP_LABEL: Readonly<Record<GroupMode, string>> = {
  apart: 'Each group by itself',
  visible: "Groups can look at each other's",
};

/** What a choice does, in the words of who fills it in. */
export const GROUP_MEANS: Readonly<Record<GroupMode, string>> = {
  apart: 'People see only what their own group adds.',
  visible:
    'People add for their own group and can read the others. They see the names of all groups.',
};

/** Without a number for an author who does not see how people are doing. */
export function withoutGroupText(count?: number): string {
  if (count === undefined) {
    return 'People without a group see only their own entries.';
  }
  if (count === 0) {
    return 'Everyone in the course has a group.';
  }
  return count === 1
    ? '1 person has no group and sees only their own entries.'
    : `${count} people have no group. Each sees only their own entries.`;
}

export const COLLECTION_ERRORS = {
  title: 'Give a title of up to 200 characters.',
  label: `Give the field a name of up to ${MAX_FIELD_LABEL} characters.`,
  options: `Give 2 to ${MAX_FIELD_OPTIONS} different choices.`,
} as const;

export const numbered = (index: number): string => `Field ${index + 1}`;
export const neededText = (count: number): string => (count === 1 ? '1 entry' : `${count} entries`);
