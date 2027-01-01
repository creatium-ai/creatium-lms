import {
  AssignmentInput,
  canBeSeen,
  Title,
  withoutControl,
  type HandInWay,
} from '@open-lms/contracts';
import { itemOf, oneLine, type DraftItem } from '../_modules/draft';
import { checkOpening, openingError, openingValues, type OpeningValues } from '../_modules/opening';
import { ASSIGNMENT_ERRORS } from './assignment-copy';

const KIND = 'assignment';

export interface AssignmentValues {
  title: string;
  instructions: string;
  accepts: readonly HandInWay[];
  /** Files can come beside them. */
  files: boolean;
  /** The course is done without it. */
  optional: boolean;
  opens: OpeningValues;
}

/** The id of its field on the page. */
export const assignmentField = (name: keyof AssignmentValues): string => `assignment-${name}`;

export type AssignmentErrors = Partial<Record<keyof AssignmentValues, string>>;

export const EMPTY_ASSIGNMENT: AssignmentValues = {
  title: '',
  instructions: '',
  accepts: ['text'],
  files: false,
  optional: false,
  opens: openingValues(null),
};

export const assignmentValuesOf = ({ title, content, ...item }: DraftItem): AssignmentValues => ({
  ...EMPTY_ASSIGNMENT,
  title,
  optional: item.optional ?? false,
  opens: openingValues(item.opens),
  ...(content.kind === KIND && {
    instructions: content.instructions,
    accepts: content.accepts,
    files: content.files ?? false,
  }),
});

interface Checking {
  values: AssignmentValues;
  /** The lesson as it was, or null for a new one. */
  was: DraftItem | null;
  key: string;
}

type Checked = { ok: true; item: DraftItem } | { ok: false; errors: AssignmentErrors };

const isRightTitle = (title: string, was: DraftItem | null): boolean =>
  Title.safeParse(title).success && (canBeSeen(title) || title === was?.title);

const errorsOf = (isTitled: boolean, wrong: ReadonlySet<unknown>): AssignmentErrors => ({
  ...(!isTitled && { title: ASSIGNMENT_ERRORS.title }),
  ...(wrong.has('instructions') && { instructions: ASSIGNMENT_ERRORS.instructions }),
  ...(wrong.has('accepts') && { accepts: ASSIGNMENT_ERRORS.accepts }),
});

/** Said where they are on, and where they were: the server leaves what is not said as it is. */
const filesOf = ({ files }: AssignmentValues, was: DraftItem | null) => {
  const had = was?.content.kind === KIND && was.content.files !== undefined;
  return files || had ? { files } : {};
};

/** The lesson as typed, or what is missing. */
export function checkAssignment({ values, was, key }: Checking): Checked {
  const title = oneLine(values.title);
  const isTitled = isRightTitle(title, was);
  const { accepts, optional } = values;
  const instructions = withoutControl(values.instructions);
  const content = AssignmentInput.safeParse({
    kind: KIND,
    instructions,
    accepts,
    ...filesOf(values, was),
  });
  const opening = checkOpening(values.opens, was?.opens);
  if (isTitled && content.success && opening.ok) {
    const description = was?.description ?? null;
    const typed = { optional, opens: opening.opens, title, description, content: content.data };
    return { ok: true, item: itemOf(was, typed, key) };
  }
  const wrong = new Set(content.error?.issues.map(({ path }) => path[0]));
  return { ok: false, errors: { ...errorsOf(isTitled, wrong), ...openingError(opening) } };
}
