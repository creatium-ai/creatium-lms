import { type LtiToolRow } from './tools.js';

type AllowedFields = LtiToolRow['allowedFields'];

/** What an admin saw of a tool before changing it. */
export interface LtiToolSeen {
  allowedFields: AllowedFields;
}

export interface LtiToolChangedMeanwhile {
  status: 'changed_meanwhile';
  fields: 'allowedFields'[];
}

const isSame = (one: AllowedFields, other: AllowedFields): boolean =>
  one.length === other.length && one.every((field) => other.includes(field));

/**
 * Null while the tool, locked by the caller, is told what the admin saw, or already what they ask
 * for: a save that is sent again after its answer was lost.
 */
export function changedMeanwhile(
  { allowedFields: now }: LtiToolRow,
  asked: AllowedFields | undefined,
  was: LtiToolSeen | undefined,
): LtiToolChangedMeanwhile | null {
  const isKnown = !asked || !was || isSame(now, was.allowedFields) || isSame(now, asked);
  return isKnown ? null : { status: 'changed_meanwhile', fields: ['allowedFields'] };
}
