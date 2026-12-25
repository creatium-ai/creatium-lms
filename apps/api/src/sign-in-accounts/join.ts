import { type InvitedPerson, type PasswordChosen } from '../invites/accounts.js';
import { type AdminCall } from './admin-api.js';
import { markByCode } from './by-code.js';
import { setFirst, waiting } from './first-password.js';
import { logged, roleBeforePassword, type RoleGiver } from './second-step.js';
import { type AccountSettings } from './settings.js';
import { signInPass } from './sign-in-pass.js';
import { nameAccount } from './users.js';

/** With a password it is their first. Without one the account signs in by emailed code. */
async function giveWayIn(
  call: AdminCall,
  id: string,
  password: string | undefined,
): Promise<PasswordChosen> {
  if (password !== undefined) {
    return setFirst(call, id, password);
  }
  await markByCode(call, id);
  return { ok: true };
}

/**
 * Lets an invited person into the account that waits for them, and signs them in this once. Only
 * an account nobody can sign in to yet: any other is left as it is and gets no pass, so a link
 * never opens an account that somebody already uses, or that a company or a directory looks after.
 *
 * The way in goes on last. If anything before it fails, the account still has none. The pass is
 * for the very account the way in was given to, and the sign-in server asks for the second step
 * after it as after a password.
 */
export async function joinByInvite(
  giver: RoleGiver,
  settings: AccountSettings,
  person: InvitedPerson,
  password: string | undefined,
): Promise<PasswordChosen> {
  const { call, log } = giver;
  const account = await logged(log, person, () => waiting(call, person));
  if (typeof account === 'string') {
    return { ok: false, refused: account };
  }
  const { id } = account;
  const { name, personId, secondStep } = person;
  if (name) {
    await logged(log, person, () => nameAccount(call, id, name));
  }
  if (secondStep) {
    await roleBeforePassword(giver, personId, account);
  }
  const given = await logged(log, person, () => giveWayIn(call, id, password));
  return given.ok ? { ok: true, issueSignInPass: () => signInPass(settings, id) } : given;
}
