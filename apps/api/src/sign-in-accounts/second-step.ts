import { type SignInCode } from '@open-lms/contracts';
import { type Log } from '../http/request-context.js';
import { type InvitedPerson, type PersonLater } from '../invites/accounts.js';
import { type AdminCall } from './admin-api.js';
import { isInUse } from './by-code-role.js';
import { AccountsFault } from './fault.js';
import { ensureRole, holdsRole } from './roles.js';
import { accountById, findAccount, isLinked, type Account } from './users.js';

export interface RoleGiver {
  call: AdminCall;
  log: Log;
  /** The realm role that makes the sign-in server ask for a one-time code. */
  role: string;
}

/** A fault, written down by ids, the call it was in and the status: never what was sent. */
export function logFault(log: Log, msg: string, personId: string, fault: AccountsFault): void {
  const { reason, step, status } = fault;
  log({
    level: 'warn',
    msg,
    personId,
    reason,
    ...(step === undefined ? {} : { step }),
    ...(status === undefined ? {} : { status }),
  });
}

/** Runs one job for one person. A fault is logged by ids, step and status, and thrown on. */
export async function logged<T>(
  log: Log,
  { personId }: Pick<InvitedPerson, 'personId'>,
  job: () => Promise<T>,
): Promise<T> {
  try {
    return await job();
  } catch (err) {
    if (err instanceof AccountsFault) {
      logFault(log, 'invite account request failed', personId, err);
    }
    throw err;
  }
}

const ROLE_FAILED = 'invite account role failed';

async function give({ call, log, role }: RoleGiver, personId: string, account: Account) {
  if ((await ensureRole(call, account.id, role)) === 'given') {
    log({ level: 'info', msg: 'invite account role given', personId });
  }
}

/**
 * At the invite: the role for an account nobody can sign in to yet, so its first sign-in is
 * asked for a code. An account that can be signed in to already is left as it is. A fault here
 * is logged and goes no further: the account is there and the invite goes out. Answers whether the
 * account waits for its first sign-in with the role on it.
 */
export async function roleAtInvite(
  giver: RoleGiver,
  person: InvitedPerson,
  found: Account | undefined,
): Promise<boolean> {
  const { call, log } = giver;
  const { personId, email } = person;
  try {
    const account = found ?? (await findAccount(call, email));
    if (!account) {
      throw new AccountsFault('unreadable', { step: 'lookup' });
    }
    if (await isInUse(call, account, person)) {
      log({ level: 'info', msg: 'invite account role skipped', personId });
      return false;
    }
    await give(giver, personId, account);
    return true;
  } catch (err) {
    if (!(err instanceof AccountsFault)) {
      throw err;
    }
    logFault(log, ROLE_FAILED, personId, err);
    return false;
  }
}

/**
 * Before a first password: the role, or a fault. With a password and no role the account could
 * be signed in to without a code, and a code set up afterwards would not count.
 */
export async function roleBeforePassword(
  giver: RoleGiver,
  personId: string,
  account: Account,
): Promise<void> {
  try {
    await give(giver, personId, account);
  } catch (err) {
    if (err instanceof AccountsFault) {
      logFault(giver.log, ROLE_FAILED, personId, err);
    }
    throw err;
  }
}

/**
 * For someone given a role that needs a code when their account may be in use already. Never for
 * an account a school's sign-in is linked to: whoever controls that sign-in could set up the
 * device, so a person checks it before the role is given by hand.
 *
 * Someone who has signed in is found by the id their sign-in carries: their address on the
 * sign-in server may have changed since, and could be another person's by now.
 *
 * `asked` for an account left as it is: its owner is shown how to turn the code on.
 */
export async function roleLater(
  { call, log, role }: RoleGiver,
  { personId, email, signInId, leaveAsIs }: PersonLater,
): Promise<SignInCode['state']> {
  try {
    const account =
      signInId === null ? await findAccount(call, email) : await accountById(call, signInId);
    if (!account) {
      return 'no_account';
    }
    if (await isLinked(call, account)) {
      return (await holdsRole(call, account.id, role)) ? 'asked' : 'check_device';
    }
    if (leaveAsIs) {
      log({ level: 'info', msg: 'sign-in code left to the person', personId });
    } else if ((await ensureRole(call, account.id, role)) === 'given') {
      log({ level: 'info', msg: 'sign-in code turned on', personId });
    }
    return 'asked';
  } catch (err) {
    if (err instanceof AccountsFault) {
      logFault(log, 'sign-in code request failed', personId, err);
    }
    throw err;
  }
}
