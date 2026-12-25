'use client';

import { useContext, type JSX, type ReactNode, type RefObject } from 'react';
import { EntryPage } from '../../admin/_entry/EntryPage';
import { InviteBrand } from './brand';

export type TitleRef = RefObject<HTMLHeadingElement | null>;

export interface InviteCardProps {
  title: string;
  /** For a card that takes another's place: the focus goes to its heading, which is then read. */
  titleRef?: TitleRef;
  lead: ReactNode;
  /** The fields or the one button. */
  children?: ReactNode;
}

/** Every state of the page behind an invite link, in the frame sign-in and sign-up have. */
export function InviteCard({ title, titleRef, lead, children }: InviteCardProps): JSX.Element {
  return (
    <EntryPage
      brand={useContext(InviteBrand)}
      label={title}
      title={title}
      lead={lead}
      heading={titleRef}
    >
      {children}
    </EntryPage>
  );
}
