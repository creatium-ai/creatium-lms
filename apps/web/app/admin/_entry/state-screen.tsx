import 'server-only';
import type { ReactNode } from 'react';
import { logoOnLight } from '../../(learner)/_home/brand';
import { companySignUp } from '../../_api/company';
import { firstAdminState } from '../../_api/first-admin';
import { loadMe } from '../../_api/me';
import { readMySignIn } from '../../_api/my-sign-in';
import { offersGoogle } from '../../_auth/google';
import { keptSignInWays } from '../../_auth/kept-sign-in-ways';
import { SIGN_IN_PATH, SIGN_OUT_PATH } from '../../_auth/session';
import { createFirstAdminAction } from '../_first-admin/create-action';
import { FirstAdmin } from '../_first-admin/FirstAdmin';
import type { AdminState } from '../_guard/decide';
import { PRODUCT_NAME } from '../_ui/brand';
import { StateScreen } from '../_ui/StateCard';
import { OrganizationIcon } from '../../_brand/TabIcon';
import type { EntryBrand } from './BrandName';
import { OwnCode } from './OwnCode';
import { countMyCodeAction } from './own-code-action';
import { SignIn } from './SignIn';
import { signInWords } from './sign-in-words';

export function entryBrand(): EntryBrand {
  return { name: process.env.LMS_NAME?.trim() || PRODUCT_NAME, picture: logoOnLight() };
}

/** On a new install nobody can sign in yet, so its first visitor creates the admin's account. */
export async function firstAdminScreen(): Promise<ReactNode> {
  const state = await firstAdminState();
  return state === 'done' ? null : (
    <FirstAdmin
      state={state}
      brand={entryBrand()}
      signInPath={SIGN_IN_PATH}
      create={createFirstAdminAction}
    />
  );
}

/** The page a signed-out person gets in place of any other: the learner's, or the admin's. */
export async function signInPage(
  learner: boolean,
  brand = entryBrand(),
  { ownSignIn = false, joinPath }: { ownSignIn?: boolean; joinPath?: string } = {},
): Promise<ReactNode> {
  const first = await firstAdminScreen();
  if (first !== null) {
    return first;
  }
  // Not awaited: a slow sign-in server must not hold up the page.
  const ways = keptSignInWays();
  return (
    <>
      {brand.icon !== undefined && (
        <OrganizationIcon
          key={brand.icon ?? brand.picture}
          icon={brand.icon}
          logo={brand.picture}
        />
      )}
      <SignIn
        brand={brand}
        path={SIGN_IN_PATH}
        learner={learner}
        joinPath={joinPath}
        companies={companySignUp()}
        own={signInWords()}
        ways={ways}
        google={ownSignIn ? Promise.resolve(false) : offersGoogle()}
      />
    </>
  );
}

/** The next step for an admin who can see to their one-time code themselves. */
async function ownCodeScreen(): Promise<ReactNode> {
  const [who, signIn] = await Promise.all([loadMe(), readMySignIn()]);
  const step = signIn.ok ? signIn.data.twoStep?.forAdmin : undefined;
  return who.kind === 'ok' && step !== undefined ? (
    <OwnCode
      step={step}
      lms={who.me.organisationId}
      signInPath={SIGN_IN_PATH}
      turnOn={countMyCodeAction}
    />
  ) : null;
}

/** What stands in for the admin area: the sign-in page, or the reason it cannot be shown. */
export async function stateScreen(state: AdminState): Promise<ReactNode> {
  const own = state.kind === 'admin_needs_code' ? await ownCodeScreen() : null;
  if (own !== null) {
    return own;
  }
  if (state.kind !== 'signed_out') {
    return <StateScreen state={state} signInPath={SIGN_IN_PATH} signOutPath={SIGN_OUT_PATH} />;
  }
  return signInPage(false);
}
