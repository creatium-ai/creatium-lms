import { type StoredDetails } from '../audit.js';
import { type AuditRow } from './query.js';

export interface PartyKey {
  type: string;
  id: string;
}

/** The other thing a record is about, by the detail that holds its id. */
const WITHIN: readonly (readonly [detail: string, type: string])[] = [
  ['courseId', 'course'],
  ['groupId', 'group'],
  ['copiedFrom', 'course'],
  ['askedBy', 'person'],
];

/**
 * The course or group a person was put in or taken out of, the course another is a copy of, or who
 * asked for a change that was decided on.
 */
export function withinOf(details: StoredDetails): PartyKey | undefined {
  for (const [detail, type] of WITHIN) {
    const id = details[detail];
    if (typeof id === 'string') {
      return { type, id };
    }
  }
  return undefined;
}

/** Everyone and everything one record names. */
export function partiesIn(row: AuditRow, within: PartyKey | undefined): PartyKey[] {
  const actor = row.actorId === null ? [] : [{ type: row.actorType, id: row.actorId }];
  return [...actor, { type: row.targetType, id: row.targetId }, ...(within ? [within] : [])];
}
