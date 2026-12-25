import { type MySignIn } from '@open-lms/contracts';
import { isFresh, type SignInMoment } from '../auth/signed-in-at.js';
import { type OwnAccount } from '../invites/accounts.js';

/** What the roles of an account say about its one-time code, in all of its LMSs together. */
export interface CodeNeed {
  /** The install asks every admin for a code, and this account is one somewhere. */
  required: boolean;
  /** The person may turn it on for their admin role themselves, see `countMyCode`. */
  byThemselves: boolean;
}

/**
 * Whether this sign-in is recent enough to change the account. One made before the authenticator
 * was set up never proved it, and one that lacks a required code is not trusted with this at all.
 */
function mayChange(
  need: CodeNeed | undefined,
  moment: SignInMoment | undefined,
  account: OwnAccount | undefined,
): boolean {
  const provenAll = (moment?.at ?? 0) >= (account?.twoStepSince ?? 0);
  return (!need?.required || moment?.otp === true) && provenAll && isFresh(moment, Date.now());
}

// What this sign-in server does not have, the one that looks after the account may.
const known = (has: boolean, managedHere: boolean) => (has || managedHere ? has : null);

const NO_ACCOUNT: OwnAccount = { managedHere: false, password: false };

/**
 * `need` is undefined on an install that asks nobody for a code. Then nothing is offered, but an
 * authenticator from before can still be taken off the account.
 */
function twoStepOf(need: CodeNeed | undefined, account: OwnAccount): Pick<MySignIn, 'twoStep'> {
  const { managedHere, twoStepSince } = account;
  const on = twoStepSince !== undefined;
  if (!need) {
    return managedHere && on
      ? { twoStep: { on, canTurnOn: false, canTurnOff: true, asked: false } }
      : {};
  }
  return {
    twoStep: {
      on: known(on, managedHere),
      canTurnOn: managedHere && !on,
      canTurnOff: managedHere && on && !need.required,
      ...(managedHere && need.byThemselves ? { forAdmin: on ? 'use' : 'set_up' } : {}),
    },
  };
}

export function stateOf(
  need: CodeNeed | undefined,
  moment: SignInMoment | undefined,
  account: OwnAccount = NO_ACCOUNT,
): MySignIn {
  const { managedHere, password } = account;
  return {
    password: { set: known(password, managedHere), canChange: managedHere },
    ...twoStepOf(need, account),
    fresh: mayChange(need, moment, account),
  };
}
