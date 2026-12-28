import type { ChangedFacts, ChangeKind, WaitingChange } from '@open-lms/contracts';
import { namesOf } from '../../../../_mcp/assistants.data';

type Fact = keyof ChangedFacts;

export const WAITING_COPY = {
  label: 'Changes that wait for you',
  see: 'See what changed',
  lead: 'Learners see it only after you press Apply.',
  before: 'Now',
  after: 'With this change',
  nothing: 'Nothing',
  added: 'This is new.',
  stale:
    'This course was changed after the assistant read it, so this no longer fits. Discard it, then ask again.',
  apply: 'Apply',
  discard: 'Discard',
  unread: 'What assistants asked for in this course could not be loaded. Reload to try again.',
  refused: 'This no longer fits the course, so nothing was changed. Discard it, then ask again.',
} as const;

export const waitingTitle = (count: number): string =>
  count === 1 ? '1 change is waiting' : `${count} changes are waiting`;

/** What became of a change that was decided on here. */
export const DECIDED = {
  applied: 'The change is applied. The course has it now.',
  discarded: 'The change is discarded. The course stays as it was.',
} as const;

/** Somebody else was first, with the other answer. */
export const DECIDED_BY_OTHER = {
  applied: 'Somebody else applied this change already. The course has it.',
  discarded: 'Somebody else discarded this change already. The course stays as it was.',
} as const;

const quoted = (name: string): string => `“${name}”`;

const WANTS: Record<ChangeKind, (name: string) => string> = {
  details: () => 'wants to change the details',
  new_module: (name) => `wants to add the module ${quoted(name)}`,
  module: (name) => `wants to change the module ${quoted(name)}`,
  new_page_lesson: (name) => `wants to add the lesson ${quoted(name)}`,
  new_link_lesson: (name) => `wants to add the lesson ${quoted(name)}`,
  lesson: (name) => `wants to change the lesson ${quoted(name)}`,
  page: (name) => `wants to rewrite the lesson ${quoted(name)}`,
};

/** "Claude wants to add the module “Exits”". */
export const wantsOf = ({ assistant, kind, name }: WaitingChange): string =>
  `${namesOf([assistant])} ${WANTS[kind](name)}`;

/** Whose assistant it was. An account that was deleted since has no name any more. */
export const askedBy = ({ askedBy: name }: WaitingChange): string =>
  name === null ? 'Asked by someone who is no longer here' : `Asked by ${name}`;

export const FACT_LABELS: Record<Fact, string> = {
  title: 'Title',
  description: 'Description',
  objectives: 'What people can do after it',
  category: 'Category',
  module: 'Module',
  position: 'Place',
  url: 'Web page',
  page: 'What learners read',
};
