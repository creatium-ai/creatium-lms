import { adminMfaRequired } from '../auth/settings.js';
import { type OwnAccount } from '../invites/accounts.js';
import { type AdminCall } from './admin-api.js';
import { ownAccounts } from './own.js';
import { holdsRoleAnyWay } from './roles.js';
import { type AccountSettings } from './settings.js';
import { signInPass } from './sign-in-pass.js';
import { findAccount } from './users.js';

/** Only where the install requires an authenticator can an account lack one it needs. */
const mayMissAuthenticator = (account: Pick<OwnAccount, 'password' | 'twoStepSince'>): boolean =>
  adminMfaRequired(process.env) && account.password && account.twoStepSince === undefined;

/**
 * An account that is there already, with a sign-in pass for whoever has just typed a code from its
 * mailbox. Only where the sign-in server itself would take an emailed code
 * (deploy/keycloak/email-code, AccountRules): never for an account that a school, a company, Google
 * or a directory signs in, nor for one that waits for its first password.
 *
 * Where the install requires an authenticator, an admin with a password and none yet gets no pass:
 * the sign-in server would let whoever reads the mailbox set one up. With an authenticator, the
 * server still asks for its code.
 */
export async function passForExisting(
  call: AdminCall,
  settings: AccountSettings,
  email: string,
): Promise<{ signInId: string; signInPass?: string } | undefined> {
  const { adminRole } = settings;
  const found = await findAccount(call, email);
  // An address that is not confirmed yet is confirmed on the sign-in page, with a code, first.
  if (!found || found.disabled || !found.confirmed) {
    return undefined;
  }
  const account = await ownAccounts(call, adminRole).look(found.id);
  if (!account?.managedHere) {
    return undefined;
  }
  const pass =
    mayMissAuthenticator(account) && (await holdsRoleAnyWay(call, found.id, adminRole))
      ? undefined
      : signInPass(settings, found.id);
  return { signInId: found.id, ...(pass ? { signInPass: pass } : {}) };
}
