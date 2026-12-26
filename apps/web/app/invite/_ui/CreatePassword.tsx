'use client';

import { useEffect, useRef, useState, type ComponentType, type JSX } from 'react';
import type { Ended as End, Ending } from '../_state/password-messages';
import {
  CreatedCard,
  HasPasswordCard,
  InviteGoogle,
  InvitedCard,
  JoinedCard,
  NotValidCard,
  type OpenCardProps,
} from './cards';
import * as C from './copy';
import { InviteCard } from './InviteCard';
import { PasswordForm } from './PasswordForm';
import { Wrap } from './styles';
import { usePasswordForm, type Join } from './usePasswordForm';

// With no account waiting for them, the page is the one an install without accounts shows.
const AFTER: Readonly<Record<Ending, ComponentType<OpenCardProps & { signInPass?: string }>>> = {
  created: CreatedCard,
  has_password: HasPasswordCard,
  no_account: InvitedCard,
  joined: JoinedCard,
  link_gone: NotValidCard,
};

/** The card that takes the form's place. The focus was in the form, so it goes to the heading. */
function Ended({ ending, ...card }: OpenCardProps & End): JSX.Element {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus(), []);
  const Card = AFTER[ending];
  return <Card {...card} titleRef={title} />;
}

export interface CreatePasswordProps extends OpenCardProps {
  join: Join;
}

function Ask({ join, onEnd, ...card }: CreatePasswordProps & { onEnd: (end: End) => void }) {
  const { invite } = card;
  const { asksName = false, passwordOptional = false } = invite;
  const form = usePasswordForm({ join, onEnd, asks: { asksName, passwordOptional } });
  return (
    <InviteCard title={C.joinTitle(invite.organisationName)} lead={<Wrap>{invite.email}</Wrap>}>
      <PasswordForm form={form} email={invite.email} />
      {passwordOptional ? <InviteGoogle {...card} /> : null}
    </InviteCard>
  );
}

/** One short page: a name if the LMS has none, a password if wanted, and they are in. */
export function CreatePassword({ join, ...card }: CreatePasswordProps): JSX.Element {
  const [end, setEnd] = useState<End | null>(null);
  return end ? <Ended {...card} {...end} /> : <Ask {...card} join={join} onEnd={setEnd} />;
}
