import { z } from 'zod';
import { NO_HALF_CHARACTER } from '@open-lms/contracts';
import { halfCharacterAt } from '../http/json-values.js';
import { ScimError } from './protocol.js';

const NOT_VALID = 'One or more attribute values are not valid';

// Without the places in a list: a directory can send hundreds of members.
const nameOf = ({ path }: z.core.$ZodIssue): string =>
  path.filter((part) => typeof part === 'string').join('.');

/** Says which attributes are wrong, by the names the schemas give them, and never a value. */
export function invalidValues({ issues }: z.ZodError): ScimError {
  const names = [...new Set(issues.map(nameOf).filter(Boolean))].join(', ');
  return new ScimError(400, 'invalidValue', names ? `${NOT_VALID}: ${names}` : NOT_VALID);
}

/** Refuses a body with half a character, which the database cannot take everywhere. */
export function checkCharacters(body: unknown): void {
  const path = halfCharacterAt(body);
  if (path) {
    throw new z.ZodError([{ code: 'custom', path, message: NO_HALF_CHARACTER }]);
  }
}

/** Reads the value of one attribute. A value that is not valid is refused under this name. */
export function attributeValue<T extends z.ZodType>(
  name: string,
  schema: T,
  value: unknown,
): z.output<T> {
  const result = schema.safeParse(value);
  if (!result.success) {
    const issues = result.error.issues.map((issue) => ({ ...issue, path: [name, ...issue.path] }));
    throw new z.ZodError(issues);
  }
  return result.data;
}
