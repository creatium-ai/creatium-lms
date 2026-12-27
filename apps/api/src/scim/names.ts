import { z } from 'zod';
import { NewGroupBody, NewPersonBody, withoutHalfCharacters } from '@open-lms/contracts';
import { attributes } from './protocol.js';

/**
 * A directory can cut a name in the middle of a character, and nobody is there to see a refusal:
 * the half is left out, so the person still comes in. With nothing else in it, no name was sent.
 */
function sentName(value: unknown): unknown {
  if (typeof value !== 'string') {
    return value;
  }
  const whole = withoutHalfCharacters(value);
  return whole === value ? value : whole.trim() || undefined;
}

export const PersonName = z.preprocess(sentName, NewPersonBody.shape.displayName);
export const PersonNameIfAny = z
  .preprocess(sentName, NewPersonBody.shape.displayName.nullish())
  .nullish();
export const GroupName = z.preprocess(sentName, NewGroupBody.shape.name);

const Part = z.preprocess(sentName, NewPersonBody.shape.displayName.optional()).optional();
/** The parts of a name. One that was not sent is not there at all, so a change leaves it alone. */
export const NameParts = attributes({
  givenName: Part,
  familyName: Part,
  formatted: Part,
}).transform((parts): Partial<Record<keyof typeof parts, string>> =>
  Object.fromEntries(Object.entries(parts).filter(([, part]) => part !== undefined)),
);
