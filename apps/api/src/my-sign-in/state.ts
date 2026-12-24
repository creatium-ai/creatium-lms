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
  { required }: CodeNeed,
  moment: SignInMoment | undefined,
  account: OwnAccount | undefined,
): boolean {
  const provenAll = (moment?.at ?? 0) >= (account?.twoStepSince ?? 0);
  return (!required || moment?.otp === true) && provenAll && isFresh(moment, Date.now());
}

const NO_ACCOUNT: OwnAccount = { managedHere: false, password: false };

export function stateOf(
  need: CodeNeed,
  moment: SignInMoment | undefined,
  account: OwnAccount = NO_ACCOUNT,
): MySignIn {
  const { managedHere, password } = account;
  const on = account.twoStepSince !== undefined;
  // What this sign-in server does not have, the one that looks after the account may.
  const known = (has: boolean) => (has || managedHere ? has : null);
  return {
    password: { set: known(password), canChange: managedHere },
    twoStep: {
      on: known(on),
      canTurnOn: managedHere && !on,
      canTurnOff: managedHere && on && !need.required,
      ...(managedHere && need.byThemselves ? { forAdmin: on ? 'use' : 'set_up' } : {}),
    },
    fresh: mayChange(need, moment, account),
  };
}
