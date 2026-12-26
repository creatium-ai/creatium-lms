import { CONTENT_FIELDS, type FormValues } from './course-form';
import { differs, keepParts, type Kept, type Part } from './keep-parts';

const SHOWN = 80;

/** On one line, and short enough for a phone. */
function brief(text: string): string {
  const line = text.replace(/\s+/g, ' ').trim();
  const letters = [...line];
  return letters.length > SHOWN ? `${letters.slice(0, SHOWN).join('').trimEnd()}…` : line;
}

const quoted = (text: string): string => (text.trim() === '' ? 'empty' : `“${brief(text)}”`);

const words = (label: string, field: 'title' | 'description' | 'objectives'): Part<FormValues> => ({
  label,
  fields: [field],
  say: (values) => quoted(values[field]),
});

const RULES = {
  on_open: 'done once it is opened',
  on_confirm: 'done when the learner says so',
} as const satisfies Record<FormValues['completionRule'], string>;

const lengthOf = ({ minutes, seconds }: FormValues): string =>
  minutes || seconds ? ` of ${minutes || '0'}:${(seconds || '0').padStart(2, '0')}` : '';

/** Everything about what a course opens: half of it would fit neither of the two. */
function sayContent(values: FormValues): string {
  const { url, kind, completionRule, percent } = values;
  if (kind === 'link') {
    return url === '' ? 'empty' : `${quoted(url)}, a page or PDF, ${RULES[completionRule]}`;
  }
  const what = url === '' ? 'an uploaded video' : `${quoted(url)}, a video${lengthOf(values)}`;
  return `${what}, done at ${percent}%`;
}

const PARTS: readonly Part<FormValues>[] = [
  words('Course name', 'title'),
  words('Description', 'description'),
  words('What people learn', 'objectives'),
  { label: 'What it opens', fields: CONTENT_FIELDS, say: sayContent },
];

export interface TheirChanges extends Kept<FormValues> {
  /** They changed something nobody typed over, and the form shows it now. */
  hasOthers: boolean;
}

/** What was typed over `was`, put on the course as someone else has saved it `now`. */
export function withTheirs(was: FormValues, typed: FormValues, now: FormValues): TheirChanges {
  const { values, clashes } = keepParts(was, typed, now, PARTS);
  return {
    // Neither is compared here: the category has a way of its own, and a course says no chosen photo.
    values: { ...values, category: typed.category, coverPhoto: typed.coverPhoto },
    clashes,
    hasOthers: PARTS.some(
      ({ fields }) => !differs(was, typed, fields) && differs(was, now, fields),
    ),
  };
}
