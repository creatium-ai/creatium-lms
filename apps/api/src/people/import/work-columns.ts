import { type OwnFieldRow } from '@open-lms/db';
import { plain } from './columns.js';

// With a space at the end, which no field of a company can have: its name is a key of the same map.
export const MANAGER = 'direct manager ';
export const START_DATE = 'start date ';

// Not "manager" alone: that can as well be the role, or the manager of a team.
const HEADINGS: ReadonlyMap<string, string> = new Map([
  ['direct manager', MANAGER],
  ['direct manager email', MANAGER],
  ['manager email', MANAGER],
  ['start date', START_DATE],
  ['employment start date', START_DATE],
]);

/**
 * The headings that stand for the direct manager and the start date. A company can have a field of
 * its own with such a name from before these were there: then the column still fills that field.
 */
export function workHeadings(fields: readonly OwnFieldRow[]): Map<string, string> {
  const own = new Set(fields.map(({ name }) => plain(name)));
  return new Map([...HEADINGS].filter(([heading]) => !own.has(heading)));
}
