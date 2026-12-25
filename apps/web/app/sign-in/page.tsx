import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { tabTitle } from '../(learner)/_home/brand';
import { homeOf } from '../_api/home';
import { loadMe } from '../_api/me';
import { ENTRY_COPY } from '../admin/_entry/copy';
import { signInPage } from '../admin/_entry/state-screen';

export const generateMetadata = () => ({ title: tabTitle(ENTRY_COPY.signIn) });

/** Sign-in for the whole site. It comes back here, which then leads to the person's own home. */
export default async function SignInPage(): Promise<ReactNode> {
  const who = await loadMe();
  if (who.kind !== 'signed_out') {
    redirect(homeOf(who));
  }
  return signInPage(false);
}
