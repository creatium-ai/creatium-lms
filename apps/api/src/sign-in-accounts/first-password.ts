import { type InvitedPerson, type PasswordChosen } from '../invites/accounts.js';
import { type AdminCall } from './admin-api.js';
import { isInUse } from './by-code-role.js';
import { ruleToShow } from './password-words.js';
import { findAccount, setPassword, type Account } from './users.js';

/** The account a first password can be set on, or why there is none. */
export async function waiting(
  call: AdminCall,
  person: Pick<InvitedPerson, 'email' | 'mailboxProven'>,
): Promise<Account | 'none' | 'ready'> {
  const account = await findAccount(call, person.email);
  if (!account) {
    return 'none';
  }
  return (await isInUse(call, account, person)) ? 'ready' : account;
}

export async function setFirst(
  call: AdminCall,
  id: string,
  password: string,
): Promise<PasswordChosen> {
  const set = await setPassword(call, id, password);
  return set.ok ? set : { ok: false, refused: 'rules', rule: ruleToShow(set.rule, password) };
}
