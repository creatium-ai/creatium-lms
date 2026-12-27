import { type InvitedPerson } from '../invites/accounts.js';
import { INVITED_ROLE, isInUse } from './by-code-role.js';
import { AccountsFault } from './fault.js';
import { ensureRole } from './roles.js';
import { logFault, type RoleGiver } from './second-step.js';
import { findAccount } from './users.js';

/** The account when nobody can sign in to it yet. One made a moment ago needs no asking. */
async function waitingId({ call }: RoleGiver, person: InvitedPerson, madeId?: string) {
  if (madeId) {
    return madeId;
  }
  const account = await findAccount(call, person.email);
  return account && !(await isInUse(call, account, person)) ? account.id : undefined;
}

/**
 * At the invite: lets an emailed code open the account, for someone who goes to the sign-in page
 * without opening their invite. The code goes to the address the invite went to, so it proves the
 * same. An account that is somebody's already is left as it is. A fault here is logged and goes no
 * further: the invite link still works.
 */
export async function codeAtInvite(
  giver: RoleGiver,
  person: InvitedPerson,
  madeId?: string,
): Promise<void> {
  const { call, log } = giver;
  const { personId } = person;
  try {
    const id = await waitingId(giver, person, madeId);
    if (id && (await ensureRole(call, id, INVITED_ROLE)) === 'given') {
      log({ level: 'info', msg: 'invite account may use a code', personId });
    }
  } catch (err) {
    if (!(err instanceof AccountsFault)) {
      throw err;
    }
    logFault(log, 'invite account code failed', personId, err);
  }
}
