import { z } from 'zod';
import { canBeSeen, NewPersonBody } from '@open-lms/contracts';
import { attributeValue } from './invalid-values.js';
import { attributes } from './protocol.js';

/**
 * A directory can send a name that nobody can see, and nobody is there to put it right. It counts
 * as one that was not sent, so that the person still comes in. A blank one stays refused.
 */
const sentName = (value: unknown): unknown =>
  typeof value === 'string' && value.trim() !== '' && !canBeSeen(value) ? undefined : value;

const { displayName } = NewPersonBody.shape;
/** For one that has to be there. */
export const PersonName = z.preprocess(sentName, displayName);
export const PersonNameIfAny = z.preprocess(sentName, displayName.nullish()).nullish();

/** A directory can echo a name that was accepted before current validation. */
export const patchedName = (field: string, value: unknown, before: string | null | undefined) =>
  typeof value === 'string' && value === before ? value : attributeValue(field, PersonName, value);

const Part = z.preprocess(sentName, displayName.optional()).optional();
/** The parts of a name. One that was not sent is not there at all, so a change leaves it alone. */
export const NameParts = attributes({
  givenName: Part,
  familyName: Part,
  formatted: Part,
}).transform((parts): Partial<Record<keyof typeof parts, string>> =>
  Object.fromEntries(Object.entries(parts).filter(([, part]) => part !== undefined)),
);
