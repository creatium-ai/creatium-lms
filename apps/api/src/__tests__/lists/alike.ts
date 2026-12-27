/** Rows to a list: more than two of the largest pages. */
export const ROWS = 240;

/** The row that others hang on. By name, time or due day it is in the middle, where no test takes one out. */
export const KEPT = 134;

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

/** Thirty rows at one microsecond, and the next thirty one microsecond on. */
export const momentOf = (index: number): string =>
  `2026-01-02T03:04:05.67890${Math.floor(index / 30)}Z`;

export const ALIKE = {
  statuses: ['active', 'invited'],
  actions: ['person.created', 'person.updated'],
} as const;
