// The rule of the real API for a change of a tool that says what was seen.
import { isDeepStrictEqual } from 'node:util';
import type { LtiTool, LtiToolChange } from '@open-lms/contracts';

const FIELDS = ['allowedFields', 'redirectUris', 'custom', 'roster'] as const;

// The order of a list says nothing.
const inOneOrder = (value: unknown): unknown => (Array.isArray(value) ? [...value].sort() : value);

/** The fields that are neither what was seen nor what is asked for, as a refusal names them. */
export function movedFields(
  tool: LtiTool,
  asked: LtiToolChange,
  was: LtiToolChange['was'],
): { path: string; message: string }[] {
  const isSame = (one: unknown, other: unknown): boolean =>
    isDeepStrictEqual(inOneOrder(one), inOneOrder(other));
  return FIELDS.filter(
    (field) =>
      asked[field] !== undefined &&
      was?.[field] !== undefined &&
      !isSame(tool[field], was[field]) &&
      !isSame(tool[field], asked[field]),
  ).map((path) => ({ path, message: 'changed meanwhile' }));
}
