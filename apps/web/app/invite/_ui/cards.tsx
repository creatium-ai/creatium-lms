'use client';

import type { InviteOpenResponse } from '@open-lms/contracts';
import type { JSX } from 'react';
import { LEARNER_HOME } from '../../(learner)/_ui/routes';
import { GoogleWay } from '../../admin/_entry/GoogleWay';
import { ADMIN_HOME } from '../../admin/_menu/menu';
import { ActionLink } from '../../admin/_ui/parts';
import { RetryButton } from '../../admin/_ui/StateActions';
import * as C from './copy';
import { InviteCard, type TitleRef } from './InviteCard';
import { CardAction, Wrap } from './styles';
import { ToSignIn } from './ToSignIn';

export interface CardProps {
  titleRef?: TitleRef;
}

/** "Continue with Google" for whoever holds the link. */
export interface GoogleInvite {
  token: string;
  offered: Promise<boolean>;
}

export interface OpenCardProps extends CardProps {
  invite: InviteOpenResponse;
  signInPath: string;
  /** Where sign-in comes back to when one account can be in several LMSs. */
  joinPath?: string;
  google?: GoogleInvite;
}

/** Through the link again, for an account that may be in another LMS already. */
const landingOf = ({ invite, joinPath }: OpenCardProps): string =>
  joinPath ?? (invite.landing === ADMIN_HOME ? ADMIN_HOME : LEARNER_HOME);

const signInOf = (props: OpenCardProps) => ({
  signInPath: props.signInPath,
  returnTo: landingOf(props),
  email: props.invite.email,
  company: props.invite.company,
});

export const InviteGoogle = (props: OpenCardProps): JSX.Element | null =>
  props.google ? (
    <GoogleWay
      google={props.google.offered}
      invite={props.google.token}
      returnTo={landingOf(props)}
    />
  ) : null;

/** For an account that has a way in already, and for an install that makes no accounts. */
export function InvitedCard(props: OpenCardProps): JSX.Element {
  const { invite, titleRef } = props;
  return (
    <InviteCard
      title={C.joinTitle(invite.organisationName)}
      titleRef={titleRef}
      lead={<Wrap>{invite.email}</Wrap>}
    >
      <ToSignIn {...signInOf(props)} label={C.CONTINUE} />
      <InviteGoogle {...props} />
    </InviteCard>
  );
}

/** They joined a moment ago. With a pass this goes on into the LMS by itself, without a sign-in. */
export function CreatedCard(props: OpenCardProps & { signInPass?: string }): JSX.Element {
  const { invite, titleRef, signInPass } = props;
  return (
    <InviteCard title={C.CREATED} titleRef={titleRef} lead={<Wrap>{invite.email}</Wrap>}>
      <ToSignIn {...signInOf(props)} signInPass={signInPass} label={C.OPEN} auto />
    </InviteCard>
  );
}

/** They got a way in somewhere else while this page was open. */
export function HasPasswordCard(props: OpenCardProps): JSX.Element {
  const { invite, titleRef } = props;
  return (
    <InviteCard title={C.HAS_PASSWORD} titleRef={titleRef} lead={<Wrap>{invite.email}</Wrap>}>
      <ToSignIn {...signInOf(props)} label={C.SIGN_IN} />
    </InviteCard>
  );
}

export interface SignInCardProps extends CardProps {
  signInPath: string;
  /** As on an open invite. */
  joinPath?: string;
}

/**
 * The API says nothing about the person behind a used link, so sign-in starts from scratch and
 * the bare address then sends them to the area that is theirs.
 */
export function JoinedCard({ signInPath, joinPath, titleRef }: SignInCardProps): JSX.Element {
  return (
    <InviteCard title={C.JOINED} titleRef={titleRef} lead={C.JOINED_NOTE}>
      <ToSignIn
        signInPath={signInPath}
        returnTo={joinPath ?? '/'}
        agrees={joinPath !== undefined}
        label={C.SIGN_IN}
      />
    </InviteCard>
  );
}

/** Someone who joined long ago may still open an old email, so sign-in is offered here too. */
export function NotValidCard({ signInPath, titleRef }: SignInCardProps): JSX.Element {
  return (
    <InviteCard title={C.NOT_VALID} titleRef={titleRef} lead={C.ASK_ADMIN}>
      <ToSignIn signInPath={signInPath} returnTo="/" label={C.SIGN_IN} />
    </InviteCard>
  );
}

/** The same for every reason, so it says nothing about the account to whoever holds the link. */
export function RefusedCard(): JSX.Element {
  return (
    <InviteCard title={C.REFUSED_TITLE} lead={C.REFUSED_NOTE}>
      <CardAction>
        <ActionLink href={LEARNER_HOME}>{C.GO_ON}</ActionLink>
      </CardAction>
    </InviteCard>
  );
}

export function NotCheckedCard(): JSX.Element {
  return (
    <InviteCard title={C.NOT_CHECKED} lead={C.TRY_LATER}>
      <CardAction>
        <RetryButton />
      </CardAction>
    </InviteCard>
  );
}
