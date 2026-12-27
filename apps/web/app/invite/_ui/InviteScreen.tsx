'use client';

import type { JSX } from 'react';
import type { OpenedInvite } from '../../_api/open-invite';
import type { EntryBrand } from '../../admin/_entry/BrandName';
import { stepOf } from '../_state/step';
import { InviteBrand } from './brand';
import {
  InvitedCard,
  JoinedCard,
  NotCheckedCard,
  NotValidCard,
  RefusedCard,
  type GoogleInvite,
} from './cards';
import { CreatePassword } from './CreatePassword';
import type { Join } from './usePasswordForm';

export interface InviteScreenProps {
  opened: OpenedInvite;
  /** The company's own name, logo and look where it has an address, or else the install's. */
  brand: EntryBrand;
  /** Where sign-in lives. Handed in: the module that knows it is for the server only. */
  signInPath: string;
  /** Where sign-in comes back to when one account can be in several LMSs. */
  joinPath?: string;
  /** Left out where the company signs its people in itself. */
  google?: GoogleInvite;
  /** The person signed in, and the invite is not for their account. */
  refused?: boolean;
  /** Lets the person in through this app's own server, for the link the page is behind. */
  join: Join;
}

function Screen(props: Omit<InviteScreenProps, 'brand'>): JSX.Element {
  const { opened, signInPath, joinPath, google, refused, join } = props;
  if (refused) {
    return <RefusedCard />;
  }
  if (opened.kind === 'open') {
    const open = { invite: opened.invite, signInPath, joinPath, google };
    return stepOf(opened) === 'password' ? (
      <CreatePassword {...open} join={join} />
    ) : (
      <InvitedCard {...open} />
    );
  }
  if (opened.kind === 'joined') {
    return <JoinedCard signInPath={signInPath} joinPath={joinPath} />;
  }
  return opened.kind === 'unavailable' ? (
    <NotCheckedCard />
  ) : (
    <NotValidCard signInPath={signInPath} />
  );
}

/** The page behind an invite link: who is invited into what, and the one way on. */
export const InviteScreen = ({ brand, ...screen }: InviteScreenProps): JSX.Element => (
  <InviteBrand value={brand}>
    <Screen {...screen} />
  </InviteBrand>
);
