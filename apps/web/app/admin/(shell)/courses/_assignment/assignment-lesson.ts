import {
  AssignmentInput,
  canBeSeen,
  Title,
  withoutControl,
  type HandInWay,
} from '@open-lms/contracts';
import { changedTo, oneLine, type DraftItem } from '../_modules/draft';
import { ASSIGNMENT_ERRORS } from './assignment-copy';
import {
  noPeers,
  peersOf,
  peersSent,
  questionErrors,
  type PeerValues,
  type QuestionErrors,
} from './peer-lesson';

export interface AssignmentValues {
  title: string;
  instructions: string;
  accepts: readonly HandInWay[];
  /** The course is done without it. */
  optional: boolean;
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
  optional: false,
  peers: noPeers(),
});

export const assignmentValuesOf = ({ title, content, ...item }: DraftItem): AssignmentValues => ({
  ...emptyAssignment(),
  title,
  optional: item.optional ?? false,
  ...(content.kind === 'assignment' && {
    instructions: content.instructions,
    accepts: content.accepts,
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

/** The lesson as typed, or what is missing. */
export function checkAssignment({ values, was, key }: Checking): Checked {
  const title = oneLine(values.title);
  const isTitled = isRightTitle(title, was);
  const { accepts, optional } = values;
  const instructions = withoutControl(values.instructions);
  const peerReview = peersSent(values.peers);
  const content = AssignmentInput.safeParse({
    kind: 'assignment',
    instructions,
    accepts,
    ...(peerReview && { peerReview }),
  });
  const peers = questionErrors(values.peers);
  if (isTitled && content.success) {
    const description = was?.description ?? null;
    const typed = { optional, title, description, content: content.data };
    const item = was ? changedTo(was, typed) : { key, id: null, started: false, ...typed };
    return { ok: true, item };
  }
  const wrong = new Set(content.error?.issues.map(({ path }) => path[0]));
  return { ok: false, errors: { ...errorsOf(isTitled, wrong), ...(peers && { peers }) } };
}
