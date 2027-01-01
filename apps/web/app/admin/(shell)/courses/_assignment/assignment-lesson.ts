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
import {
  noPeers,
  peersOf,
  peersSent,
  questionErrors,
  type PeerValues,
  type QuestionErrors,
} from './peer-lesson';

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
  peers: PeerValues;
}

/** The id of its field on the page. */
export const assignmentField = (name: keyof AssignmentValues): string => `assignment-${name}`;

export type AssignmentErrors = Partial<Record<Exclude<keyof AssignmentValues, 'peers'>, string>> & {
  peers?: QuestionErrors;
};

export const emptyAssignment = (): AssignmentValues => ({
  title: '',
  instructions: '',
  accepts: ['text'],
  files: false,
  optional: false,
  opens: openingValues(null),
  peers: noPeers(),
});

export const assignmentValuesOf = ({ title, content, ...item }: DraftItem): AssignmentValues => ({
  ...emptyAssignment(),
  title,
  optional: item.optional ?? false,
  opens: openingValues(item.opens),
  ...(content.kind === KIND && {
    instructions: content.instructions,
    accepts: content.accepts,
    files: content.files ?? false,
    peers: peersOf(content.peerReview),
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
const filesOf = ({ peers, ...values }: AssignmentValues, was: DraftItem | null) => {
  // Other learners get no files, so there are none where they review.
  const files = values.files && !peers.byLearners;
  const had = was?.content.kind === KIND && was.content.files !== undefined;
  return files || had ? { files } : {};
};

/** The lesson as typed, or what is missing. */
export function checkAssignment({ values, was, key }: Checking): Checked {
  const title = oneLine(values.title);
  const isTitled = isRightTitle(title, was);
  const { accepts, optional } = values;
  const instructions = withoutControl(values.instructions);
  const peerReview = peersSent(values.peers);
  const content = AssignmentInput.safeParse({
    kind: KIND,
    instructions,
    accepts,
    ...filesOf(values, was),
    ...(peerReview && { peerReview }),
  });
  const peers = questionErrors(values.peers);
  const opening = checkOpening(values.opens, was?.opens);
  if (isTitled && content.success && opening.ok) {
    const description = was?.description ?? null;
    const typed = { optional, opens: opening.opens, title, description, content: content.data };
    return { ok: true, item: itemOf(was, typed, key) };
  }
  const wrong = new Set(content.error?.issues.map(({ path }) => path[0]));
  const errors = { ...errorsOf(isTitled, wrong), ...openingError(opening) };
  return { ok: false, errors: { ...errors, ...(peers && { peers }) } };
}
