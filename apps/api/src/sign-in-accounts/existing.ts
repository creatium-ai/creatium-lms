import { adminMfaRequired } from '../auth/settings.js';
import { type OwnAccount, type ProvenAccounts, type Standing } from '../invites/accounts.js';
import { type AdminCall } from './admin-api.js';
import { INVITED_ROLE } from './by-code-role.js';
import { ownAccounts } from './own.js';
import { holdsRole, holdsRoleAnyWay } from './roles.js';
import { type AccountSettings } from './settings.js';
import { signInPass } from './sign-in-pass.js';
import { accountIfThere, findAccount, type Account } from './users.js';

/** Only where the install requires an authenticator can an account lack one it needs. */
const mayMissAuthenticator = (account: Pick<OwnAccount, 'password' | 'twoStepSince'>): boolean =>
  adminMfaRequired(process.env) && account.password && account.twoStepSince === undefined;

async function passFor(
  call: AdminCall,
  settings: AccountSettings,
  id: string,
  account: OwnAccount,
): Promise<string | undefined> {
  const isMissing =
    mayMissAuthenticator(account) && (await holdsRoleAnyWay(call, id, settings.adminRole));
  return isMissing ? undefined : signInPass(settings, id);
}

/**
 * An account that is there already, with a sign-in pass for whoever has just proved that they own
 * it. Only where the sign-in server itself would take an emailed code
 * (deploy/keycloak/email-code, AccountRules): never for an account that a school, a company, Google
 * or a directory signs in, nor for one that waits for its first password.
 *
 * Where the install requires an authenticator, an admin with a password and none yet gets no pass:
 * the sign-in server would let whoever reads the mailbox set one up. With an authenticator, the
 * server still asks for its code.
 */
async function standingOf(
  call: AdminCall,
  settings: AccountSettings,
  found: Account | undefined,
): Promise<Standing> {
  if (!found) {
    return { state: 'none' };
  }
  const { id, email } = found;
  if (found.disabled || email === undefined) {
    return { state: 'closed' };
  }
  // An address that is not confirmed yet is confirmed on the sign-in page, with a code, first.
  if (!found.confirmed) {
    return { state: 'unproven' };
  }
  const account = await ownAccounts(call, settings.adminRole).look(id);
  if (!account?.managedHere) {
    return { state: (await holdsRole(call, id, INVITED_ROLE)) ? 'waiting' : 'closed' };
  }
  const pass = await passFor(call, settings, id, account);
  const { passwordSince } = account;
  return {
    state: 'ready',
    signInId: id,
    email,
    ...(pass ? { signInPass: pass } : {}),
    ...(passwordSince ? { passwordSince } : {}),
  };
}

export const provenAccounts = (call: AdminCall, settings: AccountSettings): ProvenAccounts => ({
  byEmail: async (email) => standingOf(call, settings, await findAccount(call, email)),
  byId: async (id) => standingOf(call, settings, await accountIfThere(call, id)),
});

/** For whoever has just typed a code from the mailbox. Undefined when that opens nothing. */
export async function passForExisting(
  call: AdminCall,
  settings: AccountSettings,
  email: string,
): Promise<{ signInId: string; signInPass?: string } | undefined> {
  const standing = await provenAccounts(call, settings).byEmail(email);
  if (standing.state !== 'ready') {
    return undefined;
  }
  const { signInId, signInPass: pass } = standing;
  return { signInId, ...(pass ? { signInPass: pass } : {}) };
}
