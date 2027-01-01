import { MAX_PEOPLE_CONDITIONS, type OpensFor, type ShownOpensFor } from '@open-lms/contracts';

/** More groups than these are too many for one list to choose from. */
export const MOST_GROUPS = 2000;

export const PEOPLE_COPY = {
  legend: 'Opens for',
  add: 'Only for some people',
  addMore: 'Add another group or field',
  who: 'Group or field',
  choose: 'Choose one',
  answer: 'Is',
  answerExample: 'For example, Berlin',
  remove: (place: number): string => `Remove group or field ${place}`,
  match: 'How many of these groups and fields',
  whoNeeded: 'Choose a group or a field.',
  answerNeeded: 'Say what it has to be.',
  removed: 'Removed',
  gone: 'It was removed, so nobody is kept out by it.',
  others: 'Others do not have to do it, and read only \u201cOpens for some people\u201d.',
  locked:
    'Only some people can open this. It uses a group or a field that you cannot see, so you cannot change it.',
  none: 'There are no groups or fields that you can choose from.',
  more: `Only the first ${MOST_GROUPS.toLocaleString('en-US')} groups are in this list, by name.`,
  lost: 'Groups and fields could not be loaded.',
  again: 'Try again',
  letGo: 'For everyone again: the group or field was removed',
  some: 'some people',
  leftOut: 'No lesson is left that everyone has to do, so some people cannot finish this course.',
} as const;

/** What an author can choose from: what the API lets them see, and nothing else. */
export interface PeopleChoices {
  groups: readonly { id: string; name: string }[];
  /** There are more groups than `groups` has. */
  hasMore?: boolean;
  fields: readonly {
    id: string;
    name: string;
    /** The choices of a list. Left out for text. */
    options?: readonly { id: string; name: string }[];
  }[];
}

/** A group, or a field and what it is, while someone fills it in. */
export interface PeopleRow {
  /** Tells it apart on the page. */
  key: number;
  /** `group:` or `field:` and the id. Empty until it is chosen. */
  who: string;
  is: string;
  /** What it is called. Null once it was removed. */
  name: string | null;
  /** The same of what was chosen in a field. */
  answer: string | null;
}

export interface PeopleValues {
  match: OpensFor['match'];
  rows: readonly PeopleRow[];
  /** Part of it is hidden from this author, so it stays as it is. */
  locked?: ShownOpensFor;
}

type Shown = ShownOpensFor['conditions'][number];

const rowOf = (condition: Shown, key: number): PeopleRow =>
  'group' in condition
    ? { key, who: `group:${condition.group}`, is: '', name: condition.name, answer: null }
    : {
        ...{ key, who: `field:${condition.field}`, is: condition.is },
        ...{ name: condition.name, answer: condition.answer },
      };

export const peopleValues = (rule?: ShownOpensFor): PeopleValues => ({
  match: rule?.match ?? 'all',
  rows: rule && !rule.hidden ? rule.conditions.map(rowOf) : [],
  ...(rule?.hidden && { locked: rule }),
});

const EMPTY = { who: '', is: '', name: null, answer: null };

export const withPeopleRow = ({ match, rows }: PeopleValues): PeopleValues => ({
  match,
  rows: [...rows, { ...EMPTY, key: Math.max(-1, ...rows.map(({ key }) => key)) + 1 }],
});

export const isPeopleFull = ({ rows }: PeopleValues): boolean =>
  rows.length >= MAX_PEOPLE_CONDITIONS;

export const isField = ({ who }: Pick<PeopleRow, 'who'>): boolean => who.startsWith('field:');

const typedIn = (text: string): string => text.replace(/\p{Cc}+/gu, ' ').trim();

/** What is wrong with it, and nothing when it can be saved. */
export function wrongWho(row: PeopleRow): string | undefined {
  if (row.who === '') {
    return PEOPLE_COPY.whoNeeded;
  }
  return isField(row) && typedIn(row.is) === '' ? PEOPLE_COPY.answerNeeded : undefined;
}

function conditionOf({ who, is, name, answer }: PeopleRow): Shown {
  const id = who.slice(who.indexOf(':') + 1);
  return isField({ who }) ? { field: id, is: typedIn(is), name, answer } : { group: id, name };
}

export const peopleOf = ({ match, rows, locked }: PeopleValues): ShownOpensFor | undefined =>
  locked ?? (rows.length > 0 ? { match, conditions: rows.map(conditionOf) } : undefined);

/** As it is sent, without the names. */
export const bareOf = (rule: ShownOpensFor | undefined): OpensFor | null =>
  rule
    ? {
        match: rule.match,
        conditions: rule.conditions.map((one) =>
          'group' in one ? { group: one.group } : { field: one.field, is: one.is },
        ),
      }
    : null;

/** More names than this are counted, so that the line stays one. */
const NAMED = 2;
const isThere = (one: Shown): boolean =>
  one.name !== null && ('group' in one || one.answer !== null);
const calledOf = (one: Shown): string =>
  'group' in one ? (one.name ?? '') : `${one.name}: ${one.answer}`;

/** Whom something opens for, in a few words. Null when nothing it names is there any more. */
export function peopleText({ match, conditions, hidden }: ShownOpensFor): string | null {
  const names = conditions.filter(isThere).map(calledOf);
  if (hidden) {
    return PEOPLE_COPY.some;
  }
  if (names.length > NAMED) {
    return `people with ${match} of ${names.length} groups or fields`;
  }
  return names.length > 0 ? names.join(match === 'all' ? ' and ' : ' or ') : null;
}
