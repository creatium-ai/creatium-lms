import { type AdminCall } from './admin-api.js';
import { ownAccounts } from './own.js';
import { holdsRoleAnyWay } from './roles.js';
import { type AccountSettings } from './settings.js';
import { signInPass } from './sign-in-pass.js';
import { findAccount } from './users.js';

/**
 * A sign-in pass for an account that is there already, for whoever has just typed a code from its
 * mailbox. Only where the sign-in server itself would take an emailed code
 * (deploy/keycloak/email-code, AccountRules): never for an account that a school, a company, Google
 * or a directory signs in, nor for one that waits for its first password.
 *
 * An admin with a password and no authenticator yet gets none either: the sign-in server would let
 * whoever reads the mailbox set one up. With an authenticator, the server still asks for its code.
 */
export async function passForExisting(
  call: AdminCall,
  settings: AccountSettings,
  email: string,
): Promise<{ signInId: string; signInPass: string } | undefined> {
  const { adminRole } = settings;
  const found = await findAccount(call, email);
  const account = found && (await ownAccounts(call, adminRole).look(found.id));
  if (!found || !account?.managedHere) {
    return undefined;
  }
  const authenticatorMissing =
    account.password &&
    account.twoStepSince === undefined &&
    (await holdsRoleAnyWay(call, found.id, adminRole));
  const pass = authenticatorMissing ? undefined : signInPass(settings, found.id);
  return pass ? { signInId: found.id, signInPass: pass } : undefined;
}
