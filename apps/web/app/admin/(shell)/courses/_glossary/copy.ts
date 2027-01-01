import { MAX_GLOSSARY_TERMS } from '@open-lms/contracts';

export const GLOSSARY_COPY = {
  title: 'Glossary',
  add: 'Add',
  none: 'Explain the words people need in this course. They are marked where a page uses them.',
  unread: 'We could not load the glossary.',
  suggestions: 'People can suggest terms',
  suggestionsAbout: 'You decide on each one before others see it.',
  waiting: 'Suggestions',
  terms: 'Terms',
  search: 'Search terms',
  noMatch: 'No term matches your search.',
  all: 'Show all',
  newTitle: 'New term',
  editTitle: 'Edit term',
  reviewTitle: 'Suggested term',
  reviewAbout: 'Change it if you like. Once accepted, everyone in the course sees it.',
  term: 'Term',
  termHint: 'For example, Gross margin',
  meaning: 'What it means',
  meaningHint: 'Explain it in a sentence or two',
  save: 'Save',
  accept: 'Accept',
  decline: 'Decline',
  cancel: 'Cancel',
  edit: 'Edit',
  review: 'Review',
  remove: 'Delete',
  removeTitle: 'Delete this term?',
  removeBody: 'It leaves the glossary and is no longer marked in pages.',
} as const;

const TRY_AGAIN = 'We could not tell if it was saved. It is safe to try again.';
const WRONG: Readonly<Record<string, string>> = {
  known: 'This term is in the glossary already.',
  full: `A course can have ${MAX_GLOSSARY_TERMS} terms. Delete one first.`,
  changed: 'Someone else changed this term. Close this window to see it.',
  gone: 'This term is not there any more. Close this window.',
  differs: 'It was added before, without your last changes. Close this window, then edit it.',
  forbidden: 'You no longer have permission to change this course.',
  signed_out: 'Sign in again to go on.',
  invalid: 'Check the term and what it means.',
};
export const wrongText = (kind: string): string => WRONG[kind] ?? TRY_AGAIN;

export const moreWaitingText = (count: number): string =>
  `${count} more will show once you have decided on these.`;
