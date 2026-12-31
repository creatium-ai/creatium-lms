import { isDeepStrictEqual } from 'node:util';
import { z } from 'zod';
import { canBeSeen, NewPersonBody } from '@open-lms/contracts';
import { type ScimAttributes } from '@open-lms/db';
import { attributeValue } from './invalid-values.js';
import { attributes } from './protocol.js';

/**
 * A directory can send a name that nobody can see, and nobody is there to put it right. It counts
 * as one that was not sent, so that the person still comes in. A blank one stays refused.
 */
const sentName = (value: unknown): unknown =>
  typeof value === 'string' && value.trim() !== '' && !canBeSeen(value) ? undefined : value;

// Repair a damaged label so the directory can still deactivate a person.
const displayName = NewPersonBody.shape.displayName.overwrite((name) =>
  name.replace(/\p{Cs}/gu, '�'),
);
/** For one that has to be there. */
export const PersonName = z.preprocess(sentName, displayName);
export const PersonNameIfAny = z.preprocess(sentName, displayName.nullish()).nullish();

export interface NameCheck {
  checkName?: () => void;
}

/** An invisible replacement is never written. A later operation may disable the account. */
export function patchedName<T extends string | null | undefined>(
  draft: NameCheck,
  field: string,
  value: unknown,
  before: T,
): string | T {
  if (typeof value === 'string') {
    if (value === before) {
      return before;
    }
    if (sentName(value) === undefined) {
      draft.checkName ??= () => attributeValue(field, PersonName, value);
      return before;
    }
  }
  return attributeValue(field, PersonName, value);
}

export function fullName(name: ScimAttributes['name']) {
  if (!name) {
    return null;
  }
  const joined = [name.givenName, name.familyName].filter(Boolean).join(' ');
  return name.formatted ?? (joined || null);
}

/** An invisible display name or name part counts as omitted beside a real edit. */
export function checkPatchedName(
  pending: NameCheck,
  current: ScimAttributes,
  existing: ScimAttributes,
) {
  if (!pending.checkName) {
    return;
  }
  const unchanged = (Object.keys(current) as (keyof ScimAttributes)[]).every((key) =>
    isDeepStrictEqual(current[key], existing[key]),
  );
  if (unchanged) {
    pending.checkName();
  }
}

const Part = z.preprocess(sentName, displayName.optional()).optional();
/** The parts of a name. One that was not sent is not there at all, so a change leaves it alone. */
export const NameParts = attributes({
  givenName: Part,
  familyName: Part,
  formatted: Part,
}).transform((parts): Partial<Record<keyof typeof parts, string>> =>
  Object.fromEntries(Object.entries(parts).filter(([, part]) => part !== undefined)),
);
