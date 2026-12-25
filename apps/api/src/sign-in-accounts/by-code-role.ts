import { type InvitedPerson } from '../invites/accounts.js';
import { type AdminCall } from './admin-api.js';
import { holdsRole } from './roles.js';
import { hasWayIn, type Account } from './users.js';

/**
 * The realm role that marks an account the LMS made without a password. The sign-in server emails
 * a code to such an account (deploy/keycloak/email-code). It gives no rights anywhere.
 */
export const BY_CODE_ROLE = 'lms-signs-in-by-code';

/**
 * The realm role of an invited person who has not come in yet. An emailed code works for them, and
 * the sign-in server then puts the mark above in its place. Until then nobody has used the account,
 * so this one does not count as in use and the invite link still works.
 */
export const INVITED_ROLE = 'lms-invited';

export const signsInByCode = (call: AdminCall, id: string): Promise<boolean> =>
  holdsRole(call, id, BY_CODE_ROLE);

/**
 * Whether the account is somebody's already. The mark counts, so an invite link can never set the
 * first password of an account that signs in by code.
 *
 * A company sign-up that was cut off can leave a marked account behind that belongs to nobody
 * here. Only whoever has proven the mailbox in this very request may take that one up again.
 */
export async function isInUse(
  call: AdminCall,
  account: Account,
  { mailboxProven }: Pick<InvitedPerson, 'mailboxProven'>,
): Promise<boolean> {
  // Company sign-up must leave a disabled account alone, even one without a password.
  if (mailboxProven && account.disabled) {
    return true;
  }
  return (
    (await hasWayIn(call, account)) || (!mailboxProven && (await signsInByCode(call, account.id)))
  );
}
