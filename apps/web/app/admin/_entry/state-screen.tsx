import 'server-only';
import type { ReactNode } from 'react';
import { logoOnLight } from '../../(learner)/_home/brand';
import { firstAdminState } from '../../_api/first-admin';
import { keptSignInWays } from '../../_auth/kept-sign-in-ways';
import { SIGN_IN_PATH, SIGN_OUT_PATH } from '../../_auth/session';
import { createFirstAdminAction } from '../_first-admin/create-action';
import { FirstAdmin } from '../_first-admin/FirstAdmin';
import type { AdminState } from '../_guard/decide';
import { PRODUCT_NAME } from '../_ui/brand';
import { StateScreen } from '../_ui/StateCard';
import type { EntryBrand } from './BrandName';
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
export async function signInPage(learner: boolean, brand = entryBrand()): Promise<ReactNode> {
  const first = await firstAdminScreen();
  if (first !== null) {
    return first;
  }
  // Not awaited: a slow sign-in server must not hold up the page.
  const ways = keptSignInWays();
  return (
    <SignIn brand={brand} path={SIGN_IN_PATH} learner={learner} own={signInWords()} ways={ways} />
  );
}

/** What stands in for the admin area: the sign-in page, or the reason it cannot be shown. */
export async function stateScreen(state: AdminState): Promise<ReactNode> {
  if (state.kind !== 'signed_out') {
    return <StateScreen state={state} signInPath={SIGN_IN_PATH} signOutPath={SIGN_OUT_PATH} />;
  }
  return signInPage(false);
}
