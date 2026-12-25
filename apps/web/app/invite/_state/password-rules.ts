import { INVITE_LIMITS, InviteJoinBody } from '@open-lms/contracts';

export type PasswordProblem = 'empty' | 'short' | 'long';
export type NameProblem = 'empty' | 'unusable';
/** In reading order. */
export const JOIN_FIELDS = ['name', 'password'] as const;
export type JoinField = (typeof JOIN_FIELDS)[number];

export type Typed = Record<JoinField, string>;

/** What this person is asked for: the invite says, as the API found it when the link was opened. */
export interface Asks {
  asksName: boolean;
  passwordOptional: boolean;
}

export interface Problems {
  name?: NameProblem;
  password?: PasswordProblem;
}

/** The API's own length rule, so nobody waits for an answer that is already known. */
export function passwordProblem(password: string): PasswordProblem | undefined {
  if (password.length === 0) {
    return 'empty';
  }
  if (password.length < INVITE_LIMITS.passwordMin) {
    return 'short';
  }
  return password.length > INVITE_LIMITS.passwordMax ? 'long' : undefined;
}

function nameProblem(name: string): NameProblem | undefined {
  if (name.trim() === '') {
    return 'empty';
  }
  return InviteJoinBody.shape.name.safeParse(name).success ? undefined : 'unusable';
}

/** What is wrong with each field. A password is taken as typed, so nothing is trimmed. */
export function problemsOf(typed: Typed, { asksName, passwordOptional }: Asks): Problems {
  const name = asksName ? nameProblem(typed.name) : undefined;
  const skipped = passwordOptional && typed.password === '';
  const password = skipped ? undefined : passwordProblem(typed.password);
  return { ...(name ? { name } : {}), ...(password ? { password } : {}) };
}

/** The field the focus goes to. */
export const firstInvalid = (problems: Problems): JoinField | undefined =>
  JOIN_FIELDS.find((field) => problems[field] !== undefined);
