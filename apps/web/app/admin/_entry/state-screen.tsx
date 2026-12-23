import 'server-only';
import type { JSX, ReactNode } from 'react';
import { brandOf, logoOnLight } from '../../(learner)/_home/brand';
import { keptSignInWays } from '../../_auth/kept-sign-in-ways';
import { SIGN_IN_PATH, SIGN_OUT_PATH } from '../../_auth/session';
import type { AdminState } from '../_guard/decide';
import { StateScreen } from '../_ui/StateCard';
import type { EntryBrand } from './BrandName';
import { SignIn, type SignInProps } from './SignIn';
import { signInWords } from './sign-in-words';

export function entryBrand(learner = false): EntryBrand {
  const { logo, picture } = brandOf();
  return { name: logo, picture: learner ? picture : logoOnLight() };
}

/** The page a signed-out person gets in place of any other: the learner's, or the admin's. */
export function signInPage(
  learner: boolean,
  invite?: SignInProps['invite'],
  ways = keptSignInWays(),
): JSX.Element {
  return (
    <SignIn
      brand={entryBrand(learner)}
      path={SIGN_IN_PATH}
      learner={learner}
      own={signInWords()}
      invite={invite}
      ways={ways}
    />
  );
}

/** What stands in for the admin area: the sign-in page, or the reason it cannot be shown. */
export function stateScreen(state: AdminState): ReactNode {
  if (state.kind !== 'signed_out') {
    return <StateScreen state={state} signInPath={SIGN_IN_PATH} signOutPath={SIGN_OUT_PATH} />;
  }
  return signInPage(false);
}
