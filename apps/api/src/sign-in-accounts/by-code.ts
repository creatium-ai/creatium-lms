import {
  type InvitedPerson,
  type IssueSignInPass,
  type PasswordChosen,
} from '../invites/accounts.js';
import { type AdminCall } from './admin-api.js';
import { BY_CODE_ROLE, isInUse, signsInByCode } from './by-code-role.js';
import { AccountsFault } from './fault.js';
import { ensureRole } from './roles.js';
import { logFault, roleBeforePassword, type RoleGiver } from './second-step.js';
import { type AccountSettings } from './settings.js';
import { signInPass } from './sign-in-pass.js';
import { createAccount, createdUserId, findAccount } from './users.js';

interface Ready {
  id: string;
  issueSignInPass?: IssueSignInPass;
}

async function make(call: AdminCall, settings: AccountSettings, person: InvitedPerson) {
  const { location } = await createAccount(call, person.email, person.name);
  const id = createdUserId(location, settings);
  return id && { id, issueSignInPass: () => signInPass(settings, id) };
}

/** The account to mark: a new one, or one with this address that nobody can sign in to yet. */
async function accountFor(
  call: AdminCall,
  settings: AccountSettings,
  person: InvitedPerson,
): Promise<Ready | 'in_use'> {
  let found = await findAccount(call, person.email);
  if (!found) {
    const made = await make(call, settings, person);
    if (made) {
      return made;
    }
    found = await findAccount(call, person.email);
  }
  if (!found) {
    throw new AccountsFault('unreadable', { step: 'lookup' });
  }
  if (person.mayReuseAccount && (!found.confirmed || !(await person.mayReuseAccount(found.id)))) {
    return 'in_use';
  }
  return (await isInUse(call, found, person)) ? 'in_use' : { id: found.id };
}

// The reply can be lost after the server did its work. What it says now is what counts.
export async function markByCode(call: AdminCall, id: string): Promise<void> {
  try {
    await ensureRole(call, id, BY_CODE_ROLE);
  } catch (err) {
    if (!(await signsInByCode(call, id))) {
      throw err;
    }
  }
}

/**
 * Opens an account that signs in by emailed code, without a password. The mark goes on last: if
 * anything before it fails, the account has no way in, as after a password that was never set.
 */
export async function openByCode(
  giver: RoleGiver,
  settings: AccountSettings,
  person: InvitedPerson,
): Promise<PasswordChosen> {
  const { call, log } = giver;
  const { personId } = person;
  try {
    const account = await accountFor(call, settings, person);
    if (account === 'in_use') {
      return { ok: false, refused: 'ready' };
    }
    const { id, issueSignInPass } = account;
    if (person.secondStep) {
      await roleBeforePassword(giver, personId, { id, directory: false });
    }
    await markByCode(call, id);
    log({ level: 'info', msg: 'account signs in by emailed code', personId });
    return { ok: true, issueSignInPass };
  } catch (err) {
    if (err instanceof AccountsFault) {
      logFault(log, 'account without a password failed', personId, err);
    }
    throw err;
  }
}
