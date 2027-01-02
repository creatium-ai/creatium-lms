import type { ImportChange, ImportCheckResponse, ImportResponse } from '@open-lms/contracts';
import {
  COUNT_COPY,
  EXISTING_ABOUT,
  EXISTING_TITLE,
  inviteNext,
  NOBODY_NEW,
  number,
  people,
} from './import';
import { LEARNER, roleLabel } from './roles';
import { DIRECT_MANAGER, START_DATE } from './work';

export const CHANGED_TITLE = 'People to change';
export const CHANGED_ABOUT =
  'They are here already, with the same email. Look at each change before you go on.';
export const NO_INVITES = 'No invites are sent.';
export const INVITE_NEW = inviteNext('those who are new');
/** As when a role is given on a person's page. */
export const INVITES_END =
  'If someone who gets a role has an open invite, it stops working. Send them a new one after this.';
export const COURSES_END =
  'Someone who is moved loses the courses they have only through the team they leave. They keep the ones they finished.';

export const WHAT: Readonly<Record<ImportChange['what'], string>> = {
  name: 'Name',
  team: 'Team',
  role: 'Role',
  direct_manager: DIRECT_MANAGER,
  start_date: START_DATE,
};
/** For an own field in which someone has nothing yet. */
export const NOTHING = 'nothing';
const NONE: Readonly<Record<ImportChange['what'], string>> = {
  name: 'no name',
  team: 'no team',
  role: LEARNER,
  direct_manager: 'nobody',
  start_date: NOTHING,
};
/** Said between the two instead of the arrow, which a screen reader may leave out. */
export const BECOMES = 'becomes';

/** What someone has, or will have. The two admin roles have one name, so it is said once. */
export function heldText(what: ImportChange['what'], held: readonly string[]): string {
  const names = what === 'role' ? held.map(roleLabel) : held;
  return names.length > 0 ? [...new Set(names)].join(', ') : NONE[what];
}

/** Whether the check was asked to update people too. Without that, the page is about adding only. */
export const updates = ({ changesKey }: Pick<ImportCheckResponse, 'changesKey'>): boolean =>
  changesKey !== undefined;

const ADDING = {
  counts: ['new', 'existing', 'refused'],
  countCopy: COUNT_COPY,
  existingTitle: EXISTING_TITLE,
  existingAbout: EXISTING_ABOUT,
  nothing: NOBODY_NEW,
  known: 'already here',
  nobody: 'Nobody was added',
} as const;
const UPDATING = {
  counts: ['new', 'changed', 'existing', 'refused'],
  countCopy: { ...COUNT_COPY, existing: 'unchanged' },
  existingTitle: 'Unchanged',
  existingAbout:
    'They are here already, and the file changes nothing about them. A file never takes a role away.',
  nothing: 'There is nobody in this file to add or change.',
  known: 'left unchanged',
  nobody: 'Nobody was added or changed',
} as const;
export const wordsFor = (check: Pick<ImportCheckResponse, 'changesKey'>) =>
  updates(check) ? UPDATING : ADDING;

type Counts = Pick<ImportResponse, 'added' | 'changed'>;

export function savedTitle({ added, changed }: Counts, nobody: string): string {
  if (added + changed === 0) {
    return nobody;
  }
  if (added === 0) {
    return `${people(changed)} changed`;
  }
  const more = changed > 0 ? `, ${number(changed)} changed` : '';
  return `${people(added)} added${more}`;
}

/** The same when the answer was lost: who did it is not known, only how it stands. */
export function hereTitle({ added, changed }: Counts): string {
  const are = (count: number): string => `${people(count)} ${count === 1 ? 'is' : 'are'}`;
  const here = added > 0 || changed === 0 ? [`${are(added)} here now`] : [];
  return [...here, ...(changed > 0 ? [`${are(changed)} changed`] : [])].join(', ');
}
