import type { PasswordResult } from '../_actions/create-password';
import * as C from '../_ui/copy';
import type { JoinField, Problems } from './password-rules';

/** The line under each field that has something wrong with it. */
export type FieldErrors = Partial<Record<JoinField, string>>;

/** How the form ends: every one of these takes its place with another card. */
export type Ending = 'created' | 'link_gone' | 'joined' | 'has_password' | 'no_account';
export interface Ended {
  ending: Ending;
  /** Signs them in this once. It goes on in the body of a form and is kept nowhere. */
  signInPass?: string;
}
export type FormProblem = keyof typeof C.FORM_PROBLEMS;

export type Outcome =
  | ({ kind: 'ended' } & Ended)
  | { kind: 'fields'; errors: FieldErrors }
  /** Nothing is wrong with what was typed, so the form stays as it is and can be sent again. */
  | { kind: 'problem'; problem: FormProblem };

export function errorsOf({ name, password }: Problems): FieldErrors {
  return {
    ...(name ? { name: C.NAME_PROBLEMS[name] } : {}),
    ...(password ? { password: C.PASSWORD_PROBLEMS[password] } : {}),
  };
}

/** What the page does with the server's answer. */
export function outcomeOf(result: PasswordResult): Outcome {
  switch (result.kind) {
    case 'set':
      return { kind: 'ended', ending: 'created', signInPass: result.signInPass };
    case 'refused':
      return { kind: 'fields', errors: { password: result.message ?? C.NOT_ACCEPTED } };
    case 'refused_name':
      return { kind: 'fields', errors: { name: C.NAME_PROBLEMS.unusable } };
    case 'invalid':
      return { kind: 'fields', errors: errorsOf({ password: result.problem }) };
    case 'wait':
    case 'unavailable':
      return { kind: 'problem', problem: result.kind };
    default:
      return { kind: 'ended', ending: result.kind };
  }
}
