import 'server-only';
import { joinPathOf } from '../_lms/invite-consent';
import { sharesAccounts } from '../_lms/shares-accounts';
import type { JSX } from 'react';
import { readCompany } from '../_api/company';
import { companyBrand } from '../_api/company-brand';
import { openInvite } from '../_api/open-invite';
import { offersGoogle } from '../_auth/google';
import { SIGN_IN_PATH } from '../_auth/session';
import type { EntryBrand } from '../admin/_entry/BrandName';
import { entryBrand } from '../admin/_entry/state-screen';
import { joinInviteAction } from './_actions/password-action';
import { INVITE_TITLE } from './_ui/copy';
import { InviteScreen } from './_ui/InviteScreen';

// The address holds a one-time link, so it is kept out of search results.
export const inviteMetadata = {
  title: INVITE_TITLE,
  robots: { index: false, follow: false },
};

async function companyOf(company: string | undefined) {
  const found = company === undefined ? undefined : await readCompany(company);
  const brand: EntryBrand =
    company !== undefined && found?.ok ? companyBrand(company, found.data) : entryBrand();
  return { brand, ownSignIn: found?.ok === true && found.data.ownSignIn === true };
}

/**
 * Opened from an invite email by someone who is not signed in. Only joining needs a script: every
 * other state of the page works without one. The invite itself says which company it is from; the
 * address is believed only when the link has nothing to say, so nobody can put one company's name
 * over an invite from another.
 */
export async function invitePage(
  token: string,
  { address, refused = false }: { address?: string; refused?: boolean } = {},
): Promise<JSX.Element> {
  const opened = await openInvite(token);
  const named = opened.kind === 'open' ? opened.invite.company : address;
  // Whoever is refused is told nothing about the invite, so not whose it is either.
  const company = refused ? undefined : named;
  const { brand, ownSignIn } = await companyOf(company);
  return (
    <InviteScreen
      opened={opened}
      google={ownSignIn ? undefined : { token, offered: offersGoogle() }}
      brand={brand}
      signInPath={SIGN_IN_PATH}
      joinPath={sharesAccounts() ? joinPathOf(token) : undefined}
      refused={refused}
      join={joinInviteAction.bind(null, token)}
    />
  );
}
