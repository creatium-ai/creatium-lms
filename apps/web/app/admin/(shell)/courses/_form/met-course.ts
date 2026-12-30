import { looksTheSame } from '../_category/same-category';
import { isSame, type Detail } from './as-stored';
import type { FormValues } from './course-form';
import type { SeenForm } from './seen-form';
import type { TheirChanges } from './their-changes';

const known = (values: FormValues) => ({ values, videoId: null });
const sameAs = (detail: Detail) => (typed: FormValues, now: FormValues) =>
  isSame(known(typed), known(now), detail);
// The API stores a category in the spelling that is in use, whatever spaces and letters were typed.
const sameCategory = (typed: FormValues, now: FormValues): boolean =>
  looksTheSame(typed.category, now.category);

interface Compared {
  label: string;
  /** The box of the form. None for what the course opens, which is not typed into this one. */
  field?: 'title' | 'description' | 'objectives' | 'category';
  isSame: (typed: FormValues, now: FormValues) => boolean;
  say: (now: FormValues) => string;
}

const quoted = (text: string): string => (text.trim() === '' ? 'empty' : `“${text.trim()}”`);
const box = (label: string, field: 'title' | 'description' | 'objectives'): Compared => ({
  label,
  field,
  isSame: sameAs(field),
  say: (now) => quoted(now[field]),
});

const COMPARED: readonly Compared[] = [
  box('Course name', 'title'),
  box('Description', 'description'),
  box('What people learn', 'objectives'),
  {
    label: 'Category',
    field: 'category',
    isSame: sameCategory,
    say: (now) => quoted(now.category),
  },
  { label: 'What it opens', isSame: sameAs('content'), say: (now) => quoted(now.url) },
];

/**
 * A course that an earlier try had made, as it is `now`, against the form that was `typed` to make
 * it. Null when it has just that. What was typed stays and what was left empty is theirs. Who sees
 * or may do more is never put back: the order of the lessons is as the course has it.
 */
export function metCourse(typed: FormValues, now: SeenForm): TheirChanges | null {
  const theirs = now.initial;
  const differ = COMPARED.filter((part) => !part.isSame(typed, theirs));
  if (differ.length === 0) {
    return null;
  }
  const isLeftEmpty = ({ field }: Compared) => field !== undefined && typed[field].trim() === '';
  const taken = differ.filter(isLeftEmpty).map(({ field }) => [field, theirs[field as 'title']]);
  return {
    values: { ...typed, ...Object.fromEntries(taken), inOrder: theirs.inOrder },
    clashes: differ
      .filter((part) => !isLeftEmpty(part))
      .map((part) => ({ label: part.label, theirs: part.say(theirs) })),
    hasOthers: taken.length > 0,
  };
}
