import { isDeepStrictEqual } from 'node:util';
import { type LtiToolRow } from './tools.js';

/** The fields compared before a save from an older page. */
const SEEN_FIELDS = [
  'allowedFields',
  'redirectUris',
  'custom',
  'loginUrl',
  'targetLinkUri',
  'deepLinkUrl',
  'roster',
] as const;
type SeenField = (typeof SEEN_FIELDS)[number];

/** What an admin saw of a tool before changing it. */
export type LtiToolSeen = Partial<Pick<LtiToolRow, SeenField>>;

export interface LtiToolChangedMeanwhile {
  status: 'changed_meanwhile';
  fields: SeenField[];
}

// The order of a list says nothing; the order of a record's names is not compared as it is.
const inOneOrder = (value: unknown): unknown => (Array.isArray(value) ? [...value].sort() : value);
const isSame = (one: unknown, other: unknown): boolean =>
  isDeepStrictEqual(inOneOrder(one), inOneOrder(other));

/**
 * Null while the tool, locked by the caller, has what the admin saw, or already what they ask
 * for: a save that is sent again after its answer was lost.
 */
export function changedMeanwhile(
  now: LtiToolRow,
  asked: LtiToolSeen,
  was: LtiToolSeen = {},
): LtiToolChangedMeanwhile | null {
  const fields = SEEN_FIELDS.filter(
    (field) =>
      asked[field] !== undefined &&
      was[field] !== undefined &&
      !isSame(now[field], was[field]) &&
      !isSame(now[field], asked[field]),
  );
  return fields.length > 0 ? { status: 'changed_meanwhile', fields } : null;
}
