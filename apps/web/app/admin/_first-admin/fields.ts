import { FirstAdminBody } from '@open-lms/contracts';
import type { RefusedFields } from '../../_api/first-admin';
import { FIRST_ADMIN_COPY as C } from './copy';

export const FIELD_NAMES = ['firstName', 'lastName', 'email', 'password'] as const;
export type FieldName = (typeof FIELD_NAMES)[number];
export type Typed = Record<FieldName, string>;
export type FieldErrors = Partial<Record<FieldName, string>>;

export const NOTHING_TYPED: Typed = { firstName: '', lastName: '', email: '', password: '' };

/** The API's own rules, checked before asking it. The line for a field is ours. */
export function problemsIn(typed: Typed): FieldErrors {
  const parsed = FirstAdminBody.safeParse(typed);
  const wrong = new Set(parsed.error?.issues.map(({ path }) => path[0]));
  return Object.fromEntries(
    FIELD_NAMES.filter((name) => wrong.has(name)).map((name) => [name, C.problems[name]]),
  );
}

/** Only a password is refused for a reason a person can act on, so only its line is the server's. */
export function errorsFrom(refused: RefusedFields): FieldErrors {
  return Object.fromEntries(
    FIELD_NAMES.filter((name) => refused[name] !== undefined).map((name) => [
      name,
      name === 'password' ? refused.password : C.problems[name],
    ]),
  );
}
