import { needsCode, type MySignIn } from '@open-lms/contracts';
import { type Principal } from '../auth/principal.js';
import { adminMfaRequired } from '../auth/settings.js';
import { isFresh, type SignInMoment } from '../auth/signed-in-at.js';
import { type OwnAccount } from '../invites/accounts.js';

/** The install asks every admin for a code, and this person is one. They cannot turn it off. */
const isRequiredOf = (principal: Principal): boolean =>
  adminMfaRequired(process.env) &&
  (principal.adminNeedsCode !== undefined || principal.roles.some(needsCode));

/**
 * Whether this sign-in is recent enough to change the account. One made before the authenticator
 * was set up never proved it, and one that lacks a required code is not trusted with this at all.
 */
function mayChange(
  principal: Principal,
  moment: SignInMoment | undefined,
  account: OwnAccount | undefined,
): boolean {
  const provenAll = (moment?.at ?? 0) >= (account?.twoStepSince ?? 0);
  return principal.adminNeedsCode === undefined && provenAll && isFresh(moment, Date.now());
}

export function stateOf(
  principal: Principal,
  moment: SignInMoment | undefined,
  account: OwnAccount | undefined,
): MySignIn {
  const managedHere = account?.managedHere ?? false;
  const on = account?.twoStepSince !== undefined;
  const password = account?.password ?? false;
  // What this sign-in server does not have, the one that looks after the account may.
  const known = (has: boolean) => (has || managedHere ? has : null);
  return {
    password: { set: known(password), canChange: managedHere },
    twoStep: {
      on: known(on),
      canTurnOn: managedHere && !on,
      canTurnOff: managedHere && on && !isRequiredOf(principal),
    },
    fresh: mayChange(principal, moment, account),
  };
}
