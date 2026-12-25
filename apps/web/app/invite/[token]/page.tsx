import type { JSX } from 'react';
import { joinPathOf } from '../../_lms/invite-consent';
import { sharesAccounts } from '../../_lms/shares-accounts';
import { openInvite } from '../../_api/open-invite';
import { SIGN_IN_PATH } from '../../_auth/session';
import { createPasswordAction } from '../_actions/password-action';
import { INVITE_TITLE, REFUSED } from '../_ui/copy';
import { InviteScreen } from '../_ui/InviteScreen';

// The address holds a one-time link, so it is kept out of search results.
export const metadata = { title: INVITE_TITLE, robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

interface PageProps {
  params: Promise<{ token?: string }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}

/**
 * Opened from an invite email by someone who is not signed in. Only creating a first password
 * needs a script: every other state of the page works without one.
 */
export default async function InvitePage({
  params,
  searchParams,
}: PageProps): Promise<JSX.Element> {
  const { token = '' } = await params;
  const refused = (await searchParams)?.[REFUSED] === '1';
  return (
    <InviteScreen
      opened={await openInvite(token)}
      signInPath={SIGN_IN_PATH}
      joinPath={sharesAccounts() ? joinPathOf(token) : undefined}
      refused={refused}
      createPassword={createPasswordAction.bind(null, token)}
    />
  );
}
