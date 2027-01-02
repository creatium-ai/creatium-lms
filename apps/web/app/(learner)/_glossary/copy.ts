import { MAX_TERMS_A_DAY, MAX_WAITING_TERMS } from '@open-lms/contracts';
import type { ClientFailure } from '../_client/learner-api';

export const GLOSSARY_COPY = {
  title: 'Glossary',
  open: 'Open glossary',
  search: 'Search terms',
  none: 'No terms yet.',
  noMatch: 'No term matches your search.',
  mine: 'Your suggestions',
  waiting: 'Waiting for an author',
  declined: 'Not added',
  suggest: 'Suggest a term',
  term: 'Term',
  termHint: 'For example, Gross margin',
  meaning: 'What it means',
  meaningHint: 'Explain it in a sentence or two',
  who: 'An author looks at it first. Your name is not shown.',
  send: 'Send',
  back: 'Back',
} as const;

export function countOf(terms: number): string {
  if (terms === 0) {
    return GLOSSARY_COPY.none;
  }
  return terms === 1 ? '1 term' : `${terms} terms`;
}

const BY_PATH: Readonly<Record<string, string>> = {
  'body.term': 'This term is in the glossary already, or you have suggested it.',
  suggestions: 'This course does not take suggestions any more.',
  waiting: `You have ${MAX_WAITING_TERMS} suggestions waiting. Send more once an author has looked at them.`,
};
const BY_STATUS: Readonly<Record<number, string>> = {
  404: 'You do not have this course any more.',
  429: `You can suggest ${MAX_TERMS_A_DAY} terms a day. Try again tomorrow.`,
};
const LOST = 'We could not tell if it was sent. It is safe to try again.';

export function notSentText({ status, paths = [] }: ClientFailure): string {
  const named = paths.map((path) => BY_PATH[path]).find(Boolean);
  return named ?? BY_STATUS[status ?? 0] ?? LOST;
}
