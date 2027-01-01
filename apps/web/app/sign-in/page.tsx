import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { tabTitle } from '../(learner)/_home/brand';
import { homeOf } from '../_api/home';
import { loadMe } from '../_api/me';
import { pageTexts } from '../_language/page-language';
import { signInPage } from '../admin/_entry/state-screen';
import { ENTRY_WORDS } from '../admin/_entry/words';

export const generateMetadata = async () => ({
  title: tabTitle((await pageTexts(ENTRY_WORDS)).signIn),
});

/** Sign-in for the whole site. It comes back here, which then leads to the person's own home. */
export default async function SignInPage(): Promise<ReactNode> {
  const who = await loadMe();
  if (who.kind !== 'signed_out') {
    redirect(homeOf(who));
  }
  return signInPage(false);
}
