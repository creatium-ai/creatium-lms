import 'server-only';
import { sendInvitePassword, type PasswordAnswer } from '../../_api/invite-password';
import { passwordProblem, type PasswordProblem } from '../_state/password-rules';

export type PasswordResult =
  | PasswordAnswer
  /** Stopped here by the length rule the page also checks, so the API was not asked. */
  | { kind: 'invalid'; problem: PasswordProblem };

const textIn = (typed: unknown, field: 'name' | 'password'): string => {
  const value: unknown =
    typeof typed === 'object' && typed !== null ? Reflect.get(typed, field) : undefined;
  return typeof value === 'string' ? value : '';
};

/**
 * Lets the person an invite is for into the account it made. Both arguments come from a browser,
 * so both are read again here. The password goes on as typed and is kept nowhere. An empty one is
 * left out: the API knows whether that will do.
 */
export async function joinInvite(token: unknown, typed: unknown): Promise<PasswordResult> {
  if (typeof token !== 'string') {
    return { kind: 'link_gone' };
  }
  const name = textIn(typed, 'name').trim();
  const password = textIn(typed, 'password');
  const problem = password === '' ? undefined : passwordProblem(password);
  if (problem) {
    return { kind: 'invalid', problem };
  }
  const answer = await sendInvitePassword(token, {
    ...(name ? { name } : {}),
    ...(password ? { password } : {}),
  });
  if (answer.kind === 'set') {
    console.info(`Invite: a person joined ${password ? 'with a password' : 'without a password'}.`);
  }
  return answer;
}
