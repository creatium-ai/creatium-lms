import { CONTENT_FIELDS, type FormValues } from './course-form';
import { differs, keepParts, type Kept, type Part } from './keep-parts';
import { fileIn, type SeenFile, type SeenForm } from './seen-form';

const SHOWN = 80;

/** On one line, and short enough for a phone. */
function brief(text: string): string {
  const line = text.replace(/\s+/g, ' ').trim();
  const letters = [...line];
  return letters.length > SHOWN ? `${letters.slice(0, SHOWN).join('').trimEnd()}…` : line;
}

const quoted = (text: string): string => (text.trim() === '' ? 'empty' : `“${brief(text)}”`);

/** The values with the file they stand for, so that another file is a difference too. */
type WithFile = FormValues & SeenFile;
const NO_FILE: SeenFile = { videoId: '', fileName: '' };
const withFile = (values: FormValues, file: SeenFile | null): WithFile => ({
  ...values,
  ...(fileIn(values, file) ?? NO_FILE),
});

const words = (label: string, field: 'title' | 'description' | 'objectives'): Part<WithFile> => ({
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
function sayContent(values: WithFile): string {
  const { url, kind, completionRule, percent, fileName } = values;
  if (kind === 'link') {
    return url === '' ? 'empty' : `${quoted(url)}, a page or PDF, ${RULES[completionRule]}`;
  }
  const what =
    url === ''
      ? `${quoted(fileName)}, an uploaded video`
      : `${quoted(url)}, a video${lengthOf(values)}`;
  return `${what}, done at ${percent}%`;
}

const PARTS: readonly Part<WithFile>[] = [
  words('Course name', 'title'),
  words('Description', 'description'),
  words('What people learn', 'objectives'),
  { label: 'What it opens', fields: [...CONTENT_FIELDS, 'videoId'], say: sayContent },
];

/** Two people who both change one want the same, so it is no clash. */
const SWITCHES = ['inOrder'] as const;

export interface TheirChanges extends Kept<FormValues> {
  /** They changed something nobody typed over, and the form shows it now. */
  hasOthers: boolean;
}

/** The switch as I left it, else theirs. A course without lessons any more has none. */
const orderAfter = (was: FormValues, typed: FormValues, now: FormValues): boolean | undefined =>
  now.inOrder === undefined || typed.inOrder === was.inOrder ? now.inOrder : typed.inOrder;

type Seen = Pick<SeenForm, 'initial' | 'file'>;

/** What was typed over `was`, put on the course as someone else has saved it `now`. */
export function withTheirs(seen: Seen, typed: FormValues, theirs: Seen): TheirChanges {
  const was = withFile(seen.initial, seen.file);
  const mine = withFile(typed, seen.file);
  const now = withFile(theirs.initial, theirs.file);
  const { values: kept, clashes } = keepParts(was, mine, now, PARTS);
  const { videoId: _id, fileName: _name, ...values } = kept;
  const inOrder = orderAfter(was, typed, now);
  return {
    // Neither is compared here: the category has a way of its own, and a course says no chosen photo.
    values: { ...values, category: typed.category, coverPhoto: typed.coverPhoto, inOrder },
    clashes,
    hasOthers: [...PARTS.map(({ fields }) => fields), SWITCHES].some(
      (fields) => !differs(was, mine, fields) && differs(was, now, fields),
    ),
  };
}
