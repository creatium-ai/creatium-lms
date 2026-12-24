'use client';

import type { InviteOpenResponse } from '@open-lms/contracts';
import type { JSX, Ref } from 'react';
import { LEARNER_HOME } from '../../(learner)/_ui/routes';
import { ADMIN_HOME } from '../../admin/_menu/menu';
import { PRODUCT_NAME } from '../../admin/_ui/brand';
import { ActionLink } from '../../admin/_ui/parts';
import { RetryButton } from '../../admin/_ui/StateActions';
import * as C from './copy';
import { InviteCard } from './InviteCard';
import { Wrap } from './styles';
import { ToSignIn } from './ToSignIn';

export interface CardProps {
  titleRef?: Ref<HTMLHeadingElement>;
}

export interface OpenCardProps extends CardProps {
  invite: InviteOpenResponse;
  signInPath: string;
  /** Where sign-in comes back to when one account can be in several LMSs. */
  joinPath?: string;
}

const signInOf = ({ invite, signInPath, joinPath }: OpenCardProps) => ({
  signInPath,
  // Through the link again, for an account that may be in another LMS already.
  returnTo: joinPath ?? (invite.landing === ADMIN_HOME ? ADMIN_HOME : LEARNER_HOME),
  email: invite.email,
});

/** Who is invited into what, and the one way on. */
export function InvitedCard(props: OpenCardProps): JSX.Element {
  const { invite, titleRef } = props;
  return (
    <InviteCard
      icon="person"
      from={invite.organisationName}
      title={C.INVITED}
      titleRef={titleRef}
      actions={<ToSignIn {...signInOf(props)} label={C.CONTINUE} />}
    >
      This invite to <Wrap>{invite.organisationName}</Wrap> is for <Wrap>{invite.email}</Wrap>. Sign
      in with that email address to join.
    </InviteCard>
  );
}

/** The password was created here a moment ago: sign-in follows by itself. */
export function CreatedCard(props: OpenCardProps): JSX.Element {
  const { invite, titleRef } = props;
  return (
    <InviteCard
      icon="checkCircle"
      from={invite.organisationName}
      title={C.CREATED}
      titleRef={titleRef}
      actions={<ToSignIn {...signInOf(props)} label={C.CONTINUE} auto />}
    >
      Sign in with <Wrap>{invite.email}</Wrap> and your new password to join.
    </InviteCard>
  );
}

/** A password was created some other way while this page was open. */
export function HasPasswordCard(props: OpenCardProps): JSX.Element {
  const { invite, titleRef } = props;
  return (
    <InviteCard
      icon="key"
      from={invite.organisationName}
      title={C.HAS_PASSWORD}
      titleRef={titleRef}
      actions={<ToSignIn {...signInOf(props)} label={C.SIGN_IN} />}
    >
      A password was already created for <Wrap>{invite.email}</Wrap>. Sign in with it to join.
    </InviteCard>
  );
}

export interface JoinedCardProps extends CardProps {
  signInPath: string;
  /** As on an open invite. */
  joinPath?: string;
}

/**
 * The API says nothing about the person behind a used link, so sign-in starts from scratch and
 * the bare address then sends them to the area that is theirs.
 */
export function JoinedCard({ signInPath, joinPath, titleRef }: JoinedCardProps): JSX.Element {
  return (
    <InviteCard
      icon="checkCircle"
      from={PRODUCT_NAME}
      title={C.JOINED}
      titleRef={titleRef}
      actions={
        <ToSignIn
          signInPath={signInPath}
          returnTo={joinPath ?? '/'}
          agrees={joinPath !== undefined}
          label={C.SIGN_IN}
        />
      }
    >
      {C.JOINED_NOTE}
    </InviteCard>
  );
}

export function NotValidCard({ titleRef }: CardProps): JSX.Element {
  return (
    <InviteCard icon="alert" from={PRODUCT_NAME} title={C.NOT_VALID} titleRef={titleRef}>
      {C.ASK_ADMIN}
    </InviteCard>
  );
}

/** The same for every reason, so it says nothing about the account to whoever holds the link. */
export function RefusedCard(): JSX.Element {
  return (
    <InviteCard
      icon="alert"
      from={PRODUCT_NAME}
      title={C.REFUSED_TITLE}
      actions={<ActionLink href={LEARNER_HOME}>{C.GO_ON}</ActionLink>}
    >
      {C.REFUSED_NOTE}
    </InviteCard>
  );
}

export function NotCheckedCard(): JSX.Element {
  return (
    <InviteCard icon="clock" from={PRODUCT_NAME} title={C.NOT_CHECKED} actions={<RetryButton />}>
      {C.TRY_LATER}
    </InviteCard>
  );
}
