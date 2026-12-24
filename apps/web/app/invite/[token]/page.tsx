import type { JSX } from 'react';
import { openInvite } from '../../_api/open-invite';
import { keptSignInWays } from '../../_auth/kept-sign-in-ways';
import { signInPage } from '../../admin/_entry/state-screen';
import { SIGN_IN_PATH } from '../../_auth/session';
import { createPasswordAction } from '../_actions/password-action';
import { INVITE_TITLE } from '../_ui/copy';
import { InviteScreen } from '../_ui/InviteScreen';

// The address holds a one-time link, so it is kept out of search results.
export const metadata = {
  title: INVITE_TITLE,
  referrer: 'strict-origin',
  robots: { index: false, follow: false },
};
export const dynamic = 'force-dynamic';

interface PageProps {
  params: Promise<{ token?: string }>;
}

/**
 * Opened from an invite email by someone who is not signed in. Only creating a first password
 * needs a script: every other state of the page works without one.
 */
export default async function InvitePage({ params }: PageProps): Promise<JSX.Element> {
  const { token = '' } = await params;
  const opened = await openInvite(token);
  if (opened.kind === 'open' && opened.invite.account === 'ready') {
    const ways = keptSignInWays();
    const available = await ways;
    if (available.kind === 'known' && available.emailCode) {
      const { email, landing } = opened.invite;
      return signInPage(landing === '/', { email, landing }, ways);
    }
  }
  return (
    <InviteScreen
      opened={opened}
      signInPath={SIGN_IN_PATH}
      createPassword={createPasswordAction.bind(null, token)}
    />
  );
}
