import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { signUpStatus } from '../../_api/company-sign-up';
import { loadMe } from '../../_api/me';
import { SIGN_IN_PATH } from '../../_auth/session';
import { ENTRY_COPY, COMPANY_SIGN_UP_PATH } from '../_entry/copy';
import { SignUp } from '../_entry/SignUp';
import { entryBrand, firstAdminScreen } from '../_entry/state-screen';
import { ADMIN_HOME } from '../_menu/menu';
import { ADMIN_TITLE } from '../_ui/brand';

export const metadata = { title: `${ENTRY_COPY.signUp} · ${ADMIN_TITLE}` };

export default async function SignUpPage(): Promise<ReactNode> {
  const { kind } = await loadMe();
  if (kind === 'ok') {
    redirect(ADMIN_HOME);
  }
  const first = await firstAdminScreen();
  if (first !== null) {
    return first;
  }
  // Where companies sign up by themselves, that is what a new person came for.
  if (kind === 'signed_out' && (await signUpStatus()).ok) {
    redirect(COMPANY_SIGN_UP_PATH);
  }
  return <SignUp brand={entryBrand()} path={SIGN_IN_PATH} />;
}
