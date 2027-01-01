import {
  BADGE_LIMITS,
  type Badge,
  type BadgeGoal,
  type BadgePerson,
  type BadgeShape,
} from '@open-lms/contracts';
import { givenOn } from '../../../../_badges/copy';

export const BADGES_PATH = '/admin/settings/badges';
export const NEW_PATH = `${BADGES_PATH}/new`;
export const badgePath = (id: string): string => `${BADGES_PATH}/${id}`;

export const LEAD = 'What people get for a course they finished, or from you.';
/** What could not be read, in the plural. */
export const ROWS = 'badges';
export const BADGES = 'Badges';
export const ADD = 'Add a badge';
export const EMPTY = {
  title: 'No badges yet',
  body: 'Add one, such as First aid. People get it when they finish a course, or you give it.',
} as const;
export const FULL = `You can have up to ${BADGE_LIMITS.badges} badges.`;
export const OFF = 'Turned off';

export const peopleText = (total: number): string =>
  `${total.toLocaleString('en-US')} ${total === 1 ? 'person' : 'people'}`;
export const holdersText = (total: number): string =>
  `${peopleText(total)} ${total === 1 ? 'has' : 'have'} it`;

export const PICTURE = {
  label: 'Your own picture',
  hint: 'PNG or JPG. It is shown in place of the shape.',
  choose: 'Choose a picture',
  remove: 'Remove',
  otherType: 'Choose a PNG or JPG file.',
  unreadable: 'This file could not be read as a picture. Choose another PNG or JPG file.',
  tooLarge: 'This picture has too many pixels. Make it smaller first.',
} as const;

/** Stands in the form for what gave a badge until it was deleted. */
export const DELETED = 'A deleted course';
const FINISHING = 'For finishing';
export function goalText({ goal }: Pick<Badge, 'goal'>): string {
  if (goal.kind === 'hand') {
    return 'Given by an admin';
  }
  return `${FINISHING} ${goal.title ?? 'a deleted course'}`;
}

export const SHAPES: Readonly<Record<BadgeShape, string>> = {
  round: 'Round',
  shield: 'Shield',
  hexagon: 'Hexagon',
  star: 'Star',
};

export const FORM = {
  badge: 'Badge',
  name: 'Name',
  nameHint: 'First aid',
  about: 'What it is for',
  aboutHint: 'Finished the first aid training',
  shape: 'Shape',
  shapeNote: 'Drawn in the colors of your company.',
  goal: 'People get it',
  goalNote: 'You can always give it by hand too.',
  path: 'Learning path',
  choosePath: 'Choose a learning path',
  searchPaths: 'Search learning paths',
  /** Said when another course or path is chosen for a badge that is there already. */
  fromNow: 'It counts from now on. Give it by hand to whoever finished before.',
  active: {
    label: 'People can get this badge',
    description: 'When it is off, whoever has it keeps it.',
  },
  save: 'Save',
  saving: 'Saving',
} as const;

export const GOALS: Readonly<Record<BadgeGoal['kind'], string>> = {
  course: 'When they finish a course',
  path: 'When they finish a learning path',
  hand: 'Only from an admin',
};

export const WRONG = {
  name: 'Give it a name.',
  about: 'Say what it is for.',
  course: 'Choose the course.',
  path: 'Choose the learning path.',
} as const;

export const REMOVE = {
  button: 'Delete badge',
  title: 'Delete this badge?',
  message: 'This works only if nobody was ever given it. You cannot get it back.',
} as const;
export const SAID = 'Saved.';

export const PEOPLE = {
  title: 'People with this badge',
  pager: 'Pages of people',
  loading: 'Loading people',
  rows: 'people',
  nobody: 'Nobody has it yet.',
} as const;

export const GIVE = {
  button: 'Give to a person',
  title: 'Give this badge',
  hint: 'They see it in their settings.',
  person: 'Person',
  submit: 'Give badge',
  cancel: 'Cancel',
  turnedOff: 'The account of this person is turned off.',
} as const;
export const gaveText = (name: string): string => `${name} has the badge.`;

export const TAKE = {
  button: 'Take back',
  title: 'Take this badge back?',
  message: 'They no longer see it. You can give it again.',
} as const;
export const tookText = (name: string): string => `${name} no longer has the badge.`;

export const nameOf = ({ name, email }: Pick<BadgePerson, 'name' | 'email'>): string =>
  name ?? email;
export const howText = ({ givenAt, byHand }: BadgePerson): string =>
  byHand ? `${givenOn(givenAt)} by an admin` : givenOn(givenAt);

export const GONE = {
  title: 'This badge is not here',
  body: 'It may have been deleted.',
  back: 'Back to badges',
} as const;
