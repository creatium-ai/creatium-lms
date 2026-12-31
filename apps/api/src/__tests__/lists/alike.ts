import { sql } from 'drizzle-orm';

/** Rows to a list: more than two of the largest pages. */
export const ROWS = 240;

/**
 * The course, path and group that other lists hang on. By name, time and due day it is among the
 * last, and its id puts it behind all that are like it: at the end that tests take away.
 */
export const KEPT = 237;
const LAST_ID = 'ffffffff-ffff-4fff-bfff-ffffffffffff';
export const idOf = (index: number): string => (index === KEPT ? LAST_ID : crypto.randomUUID());

/** One name in other cases, with accents, in other scripts, and as long as a name can be. */
const NAMES = [
  'Asha',
  'asha',
  'ASHA',
  'Zoe',
  'Zoë',
  'zoé',
  'Émile',
  'İpek',
  'Straße',
  '"Quoted\\"',
  'आशा',
  'अनिता',
  'आ'.repeat(195),
  '\u{1F393}'.repeat(97),
];

/** One of the few names, so that many rows have the same. */
export const nameOf = (index: number): string => NAMES[index % NAMES.length];

/** For a table that takes a name once, in any letter case. */
export const uniqueNameOf = (index: number): string => `${nameOf(index)} ${index}`;

/** The same for skills, whose names have 120 characters at most. An emoji counts as two. */
export const skillNameOf = (index: number): string =>
  `${[...nameOf(index)].slice(0, 58).join('')} ${index}`;

/** Thirty rows at one microsecond, and the next thirty one microsecond on. */
export const momentOf = (index: number): string =>
  `2026-01-02T03:04:05.67890${Math.floor(index / 30)}Z`;

export const ALIKE = {
  statuses: ['active', 'invited'],
  actions: ['person.created', 'person.updated'],
} as const;

interface Row {
  id: string;
}

export const each = <T>(make: (index: number) => T): T[] =>
  Array.from({ length: ROWS }, (_, i) => make(i));
export const at = (index: number) => sql`${momentOf(index)}::timestamptz`;
export const idsOf = (rows: Row[]): string[] => rows.map(({ id }) => id);
